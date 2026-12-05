/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const DemoAvatar = () => {
  return (
    <svg
      role="img"
      aria-label="MedForge prototype user avatar"
      viewBox="0 0 40 40"
      className="w-full h-full"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect width="40" height="40" rx="20" fill="#131315" />
      <circle cx="20" cy="15" r="7" fill="#10b981" fillOpacity="0.85" />
      <path
        d="M8 35c1.8-6.5 6.8-10 12-10s10.2 3.5 12 10"
        fill="#9ed2b5"
        fillOpacity="0.75"
      />
      <path
        d="M15 26.5c1.5 2 3.2 3 5 3s3.5-1 5-3"
        fill="none"
        stroke="#003824"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
};
