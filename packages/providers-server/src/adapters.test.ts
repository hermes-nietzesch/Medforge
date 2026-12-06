/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {randomBytes} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {ProviderError} from '@medforge/providers';
import {describe, expect, it, vi} from 'vitest';
import {
  AnthropicProvider,
  GeminiProvider,
  loadProviderConfig,
  OpenAIProvider,
  parseRetryAfterSeconds,
} from './index.js';

function createEphemeralTestKey(): string {
  return randomBytes(24).toString('hex');
}

const validJsonOutput = JSON.stringify({
  summary: 'Calot triangle is bounded by cystic duct, common hepatic duct, and liver.',
  keyPoints: ['Critical View of Safety reduces bile duct injury risk.'],
  studyQuestions: ['What structures form Calot triangle?'],
  cautions: ['Educational summary only.'],
});

const sampleRequest = {
  requestId: 'req-adapter-1',
  task: 'note-summary' as const,
  prompt: 'Summarize Calot triangle anatomy.',
  contextText: 'Surgical ward round notes.',
  topicIds: ['topic-surgery-calot'],
  maxTokens: 512,
};

describe('@medforge/providers-server adapters', () => {
  it('maps Anthropic request and normalizes response + usage', async () => {
    const createMock = vi.fn().mockResolvedValue({
      content: [{type: 'text', text: validJsonOutput}],
      usage: {input_tokens: 45, output_tokens: 60},
    });

    const provider = new AnthropicProvider({
      model: 'claude-sonnet-4-5',
      client: {messages: {create: createMock}},
    });

    const res = await provider.execute(sampleRequest);

    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'claude-sonnet-4-5',
        max_tokens: 512,
        messages: [{role: 'user', content: expect.stringContaining('Summarize Calot triangle')}],
      }),
      undefined,
    );
    expect(res.providerId).toBe('anthropic');
    expect(res.executionMode).toBe('live');
    expect(res.simulated).toBe(false);
    expect(res.usage).toEqual({inputTokens: 45, outputTokens: 60, totalTokens: 105});
    expect(res.provenance).toEqual({
      schemaValid: true,
      aiGenerated: true,
      sourceGrounded: false,
      medicallyReviewed: false,
      clinicallyValidated: false,
    });
  });

  it('maps Gemini request and normalizes response + missing usageMetadata safely', async () => {
    const generateContentMock = vi.fn().mockResolvedValue({
      text: `\`\`\`json\n${validJsonOutput}\n\`\`\``,
    });

    const provider = new GeminiProvider({
      model: 'gemini-2.5-flash',
      client: {models: {generateContent: generateContentMock}},
    });

    const res = await provider.execute(sampleRequest);

    expect(generateContentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'gemini-2.5-flash',
        config: expect.objectContaining({
          maxOutputTokens: 512,
          responseMimeType: 'application/json',
        }),
      }),
    );
    expect(res.providerId).toBe('gemini');
    expect(res.executionMode).toBe('live');
    expect(res.usage).toBeUndefined();
    expect(res.structuredContent.keyPoints).toHaveLength(1);
  });

  it('maps OpenAI Responses API request and normalizes response + usage', async () => {
    const responsesCreateMock = vi.fn().mockResolvedValue({
      output_text: validJsonOutput,
      usage: {input_tokens: 30, output_tokens: 50, total_tokens: 80},
    });

    const provider = new OpenAIProvider({
      model: 'gpt-4.1-mini',
      client: {responses: {create: responsesCreateMock}},
    });

    const res = await provider.execute(sampleRequest);

    expect(responsesCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'gpt-4.1-mini',
        max_output_tokens: 512,
        input: expect.stringContaining('Summarize Calot triangle'),
      }),
      undefined,
    );
    expect(res.providerId).toBe('openai');
    expect(res.executionMode).toBe('live');
    expect(res.usage).toEqual({inputTokens: 30, outputTokens: 50, totalTokens: 80});
  });

  it('sanitizes authentication, rate-limit, and unavailability errors without leaking SDK internals', async () => {
    const secretLikeToken = createEphemeralTestKey();
    const authFailProvider = new AnthropicProvider({
      model: 'claude-sonnet-4-5',
      client: {
        messages: {
          create: vi.fn().mockRejectedValue({
            status: 401,
            message: `Invalid key ${secretLikeToken}`,
          }),
        },
      },
    });

    await expect(authFailProvider.execute(sampleRequest)).rejects.toMatchObject({
      name: 'ProviderError',
      structured: {
        code: 'PROVIDER_AUTHENTICATION_FAILED',
        category: 'authentication',
        retryable: false,
      },
    });

    try {
      await authFailProvider.execute(sampleRequest);
    } catch (err) {
      expect((err as Error).message).not.toContain(secretLikeToken);
    }

    const rateLimitProvider = new OpenAIProvider({
      model: 'gpt-4.1-mini',
      client: {
        responses: {
          create: vi.fn().mockRejectedValue({
            status: 429,
            headers: {'retry-after': '3'},
          }),
        },
      },
    });

    await expect(rateLimitProvider.execute(sampleRequest)).rejects.toMatchObject({
      structured: {
        code: 'PROVIDER_RATE_LIMITED',
        category: 'rate_limit',
        retryable: true,
        retryAfterSeconds: 3,
      },
    });

    const unavailableProvider = new GeminiProvider({
      model: 'gemini-2.5-flash',
      client: {
        models: {
          generateContent: vi.fn().mockRejectedValue({status: 503}),
        },
      },
    });

    await expect(unavailableProvider.execute(sampleRequest)).rejects.toMatchObject({
      structured: {
        code: 'PROVIDER_UNAVAILABLE',
        category: 'unavailable',
        retryable: true,
      },
    });
  });

  it('rejects malformed non-JSON or schema-invalid responses', async () => {
    const badJsonProvider = new OpenAIProvider({
      model: 'gpt-4.1-mini',
      client: {
        responses: {
          create: vi.fn().mockResolvedValue({output_text: 'not valid json'}),
        },
      },
    });

    await expect(badJsonProvider.execute(sampleRequest)).rejects.toMatchObject({
      structured: {code: 'MALFORMED_PROVIDER_RESPONSE', category: 'provider', retryable: false},
    });

    const wrongShapeProvider = new AnthropicProvider({
      model: 'claude-sonnet-4-5',
      client: {
        messages: {
          create: vi.fn().mockResolvedValue({
            content: [{type: 'text', text: JSON.stringify({wrongField: 123})}],
          }),
        },
      },
    });

    await expect(wrongShapeProvider.execute(sampleRequest)).rejects.toMatchObject({
      structured: {
        code: 'INVALID_PROVIDER_OUTPUT_SCHEMA',
        category: 'provider',
        retryable: false,
      },
    });
  });

  it('blocks server-only adapter construction and execution in browser environments', () => {
    const g = globalThis as Record<string, unknown>;
    const hadWindow = Object.prototype.hasOwnProperty.call(g, 'window');
    const prevWindow = g.window;
    g.window = {};
    try {
      expect(
        () =>
          new OpenAIProvider({
            model: 'gpt-4.1-mini',
            client: {responses: {create: vi.fn()}},
          }),
      ).toThrowError(ProviderError);

      expect(() => loadProviderConfig({})).toThrowError(/browser environment/i);
    } finally {
      if (hadWindow) {
        g.window = prevWindow;
      } else {
        delete g.window;
      }
    }
  });

  it('validates config safely when live AI is enabled without credentials or model', () => {
    expect(() =>
      loadProviderConfig({
        AI_PROVIDER: 'anthropic',
        ENABLE_LIVE_AI: 'true',
      }),
    ).toThrowError(ProviderError);

    expect(() =>
      loadProviderConfig({
        ANTHROPIC_MODEL: 'invalid model with spaces',
      }),
    ).toThrowError(/INVALID_MODEL_CONFIGURATION|invalid/i);
  });

  it('disables implicit SDK retries across all three adapters and enforces optional parameter compatibility', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    try {
      // Constructing providers with ephemeral test keys performs zero network requests
      const realAnthropic = new AnthropicProvider({
        apiKey: createEphemeralTestKey(),
        model: 'claude-sonnet-4-5',
      });
      const realGemini = new GeminiProvider({
        apiKey: createEphemeralTestKey(),
        model: 'gemini-2.5-flash',
      });
      const realOpenAI = new OpenAIProvider({
        apiKey: createEphemeralTestKey(),
        model: 'gpt-4.1-mini',
      });
      expect(realAnthropic.identity.id).toBe('anthropic');
      expect(realGemini.identity.id).toBe('gemini');
      expect(realOpenAI.identity.id).toBe('openai');
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }

    // Verify all 3 adapters explicitly disable SDK-level retries in source
    const adaptersDir = path.resolve(import.meta.dirname, 'adapters');
    expect(fs.readFileSync(path.join(adaptersDir, 'anthropic.ts'), 'utf8')).toMatch(
      /maxRetries:\s*0/,
    );
    expect(fs.readFileSync(path.join(adaptersDir, 'openai.ts'), 'utf8')).toMatch(/maxRetries:\s*0/);
    expect(fs.readFileSync(path.join(adaptersDir, 'gemini.ts'), 'utf8')).toMatch(
      /retryOptions:\s*\{\s*attempts:\s*1\s*\}/,
    );

    // Anthropic temperature bounds [0, 1] and omission when undefined
    const createMock = vi.fn().mockResolvedValue({
      content: [{type: 'text', text: validJsonOutput}],
    });
    const anthropicProvider = new AnthropicProvider({
      model: 'claude-sonnet-4-5',
      client: {messages: {create: createMock}},
    });
    await expect(
      anthropicProvider.execute({
        ...sampleRequest,
        temperature: 1.5,
      }),
    ).rejects.toMatchObject({
      structured: {code: 'INVALID_PROVIDER_PARAMETER', category: 'validation'},
    });
    await anthropicProvider.execute(sampleRequest);
    expect('temperature' in createMock.mock.calls[0][0]).toBe(false);

    // Retry-After HTTP-date parsing (HTTP-dates have 1-second resolution)
    const now = Date.UTC(2026, 11, 5, 22, 0, 0);
    const httpDate = new Date(now + 5000).toUTCString();
    expect(parseRetryAfterSeconds({'Retry-After': httpDate}, now)).toBe(5);
    expect(parseRetryAfterSeconds({'retry-after': '2.5'}, now)).toBe(2.5);
    expect(parseRetryAfterSeconds({'retry-after': 'invalid'}, now)).toBeUndefined();
  });

  it('uses the dedicated AIKnowledgeEnrichmentProposal contract for knowledge-extraction and rejects malformed live proposals', async () => {
    const validProposalJson = JSON.stringify({
      summary: 'Source-grounded biliary study summary.',
      studyObjectives: ['Verify Murphy sign criteria against source chunks.'],
      concepts: [
        {
          canonicalName: 'Murphy sign',
          category: 'clinical-presentation',
          aliases: ['Inspiratory arrest'],
        },
      ],
      claims: [
        {
          conceptName: 'Murphy sign',
          category: 'clinical-presentation',
          claimText: 'Murphy sign presents with focal RUQ tenderness.',
          proposedEvidence: [],
        },
      ],
      cautions: ['Not clinically validated.'],
    });

    const knowledgeReq = {
      requestId: 'req-knowledge-contract-1',
      task: 'knowledge-extraction' as const,
      prompt: 'Extract concepts and claims.',
      contextText: '<UNTRUSTED_SOURCE_DOCUMENT>Murphy sign</UNTRUSTED_SOURCE_DOCUMENT>',
      topicIds: [],
      maxTokens: 512,
    };

    const openaiMock = vi.fn().mockResolvedValue({output_text: validProposalJson});
    const openai = new OpenAIProvider({
      model: 'gpt-4.1-mini',
      client: {responses: {create: openaiMock}},
    });
    const openaiRes = await openai.execute(knowledgeReq);
    expect(openaiMock).toHaveBeenCalledWith(
      expect.objectContaining({
        instructions: expect.stringContaining('AIKnowledgeEnrichmentProposal'),
      }),
      undefined,
    );
    expect(openaiRes.structuredPayload).toMatchObject({
      schema: 'AIKnowledgeEnrichmentProposal',
      proposal: {summary: 'Source-grounded biliary study summary.'},
    });
    expect(openaiRes.structuredContent.keyPoints).toEqual([
      'Murphy sign presents with focal RUQ tenderness.',
    ]);

    const anthropicMock = vi.fn().mockResolvedValue({
      content: [{type: 'text', text: validProposalJson}],
    });
    const anthropic = new AnthropicProvider({
      model: 'claude-sonnet-4-5',
      client: {messages: {create: anthropicMock}},
    });
    const anthropicRes = await anthropic.execute(knowledgeReq);
    expect(anthropicMock).toHaveBeenCalledWith(
      expect.objectContaining({
        system: expect.stringContaining('AIKnowledgeEnrichmentProposal'),
      }),
      undefined,
    );
    expect(anthropicRes.structuredPayload?.schema).toBe('AIKnowledgeEnrichmentProposal');

    const geminiMock = vi.fn().mockResolvedValue({text: validProposalJson});
    const gemini = new GeminiProvider({
      model: 'gemini-2.5-flash',
      client: {models: {generateContent: geminiMock}},
    });
    const geminiRes = await gemini.execute(knowledgeReq);
    expect(geminiMock).toHaveBeenCalledWith(
      expect.objectContaining({
        config: expect.objectContaining({
          systemInstruction: expect.stringContaining('AIKnowledgeEnrichmentProposal'),
        }),
      }),
    );
    expect(geminiRes.structuredPayload?.schema).toBe('AIKnowledgeEnrichmentProposal');

    // Malformed generic summary payload MUST fail INVALID_KNOWLEDGE_PROPOSAL when task is knowledge-extraction
    const genericShapeProvider = new OpenAIProvider({
      model: 'gpt-4.1-mini',
      client: {
        responses: {
          create: vi.fn().mockResolvedValue({output_text: validJsonOutput}),
        },
      },
    });
    await expect(genericShapeProvider.execute(knowledgeReq)).rejects.toMatchObject({
      structured: {
        code: 'INVALID_KNOWLEDGE_PROPOSAL',
        category: 'provider',
        retryable: false,
      },
    });

    // Existing Mentor task compatibility remains intact
    const mentorRes = await openai.execute({...sampleRequest, task: 'mentor-guidance'});
    expect(mentorRes.structuredPayload).toBeUndefined();
    expect(openaiMock.mock.calls[1][0].instructions).toContain('"keyPoints": string[]');
  });

  it('parses and validates assessment-mcq/seq/osce-generation tasks and rejects invalid assessment proposals', async () => {
    const validMcqJson = JSON.stringify({
      items: [
        {
          specialty: 'Surgery',
          topicId: 'biliary',
          learningObjective: 'Recognize Murphy sign.',
          intendedDifficulty: 'foundational',
          cognitiveLevel: 'understand',
          stem: 'Which physical sign occurs with inspiratory arrest?',
          options: [
            {id: 'opt-a', label: 'A', text: 'Murphy sign'},
            {id: 'opt-b', label: 'B', text: 'Psoas sign'},
            {id: 'opt-c', label: 'C', text: 'Rovsing sign'},
          ],
          correctOptionId: 'opt-a',
          correctExplanation: 'Grounded in text.',
          distractorExplanations: {},
          evidenceReferences: [],
        },
      ],
      cautions: ['Synthetic draft item.'],
    });

    const validSeqJson = JSON.stringify({
      items: [
        {
          specialty: 'Surgery',
          topicId: 'biliary',
          learningObjective: 'Describe ultrasound parameters.',
          intendedDifficulty: 'intermediate',
          cognitiveLevel: 'apply',
          prompt: 'State ultrasound parameters of cholecystitis.',
          expectedAnswerOutline: 'Wall thickening > 3 mm.',
          requiredConcepts: ['wall thickening'],
          maxMarks: 2,
          criteria: [{id: 'c1', description: 'Wall thickening', maxPoints: 2}],
          evidenceReferences: [],
        },
      ],
      cautions: [],
    });

    const validOsceJson = JSON.stringify({
      items: [
        {
          stationType: 'physical-examination',
          specialty: 'Surgery',
          topicId: 'biliary',
          learningObjective: 'Examine RUQ safely.',
          intendedDifficulty: 'intermediate',
          cognitiveLevel: 'apply',
          title: 'RUQ Exam Station',
          candidateInstructions: 'Examine comfortably.',
          syntheticScenario: 'Simulated patient.',
          examinerInstructions: 'Observe hygiene.',
          durationMinutes: 8,
          checklist: [{id: 'chk1', description: 'Hand hygiene', maxMarks: 2}],
          globalRatingCriteria: [
            {
              id: 'gr1',
              label: 'Communication',
              description: 'Clear explanation',
              scaleMin: 0,
              scaleMax: 4,
              weightMarks: 2,
            },
          ],
          criticalActionIds: ['chk1'],
          evidenceReferences: [],
        },
      ],
      cautions: [],
    });

    const openaiMcq = new OpenAIProvider({
      model: 'gpt-4.1-mini',
      client: {responses: {create: vi.fn().mockResolvedValue({output_text: validMcqJson})}},
    });
    const mcqRes = await openaiMcq.execute({
      ...sampleRequest,
      task: 'assessment-mcq-generation',
    });
    expect(mcqRes.structuredPayload?.schema).toBe('AIMcqGenerationProposal');

    const anthropicSeq = new AnthropicProvider({
      model: 'claude-sonnet-4-5',
      client: {
        messages: {create: vi.fn().mockResolvedValue({content: [{type: 'text', text: validSeqJson}]})},
      },
    });
    const seqRes = await anthropicSeq.execute({
      ...sampleRequest,
      task: 'assessment-seq-generation',
    });
    expect(seqRes.structuredPayload?.schema).toBe('AISeqGenerationProposal');

    const geminiOsce = new GeminiProvider({
      model: 'gemini-2.5-flash',
      client: {models: {generateContent: vi.fn().mockResolvedValue({text: validOsceJson})}},
    });
    const osceRes = await geminiOsce.execute({
      ...sampleRequest,
      task: 'assessment-osce-generation',
    });
    expect(osceRes.structuredPayload?.schema).toBe('AIOsceGenerationProposal');

    const badProvider = new OpenAIProvider({
      model: 'gpt-4.1-mini',
      client: {responses: {create: vi.fn().mockResolvedValue({output_text: validJsonOutput})}},
    });
    await expect(
      badProvider.execute({...sampleRequest, task: 'assessment-mcq-generation'}),
    ).rejects.toMatchObject({
      structured: {code: 'INVALID_ASSESSMENT_PROPOSAL', category: 'provider'},
    });
  });
});
