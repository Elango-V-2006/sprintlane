export function Scenery() {
  return (
    <svg
      className="art"
      viewBox="0 0 640 150"
      preserveAspectRatio="xMaxYMid slice"
      aria-hidden
    >
      <defs>
        <linearGradient id="mist">
          <stop stopColor="#e3f4ee" />
          <stop offset="1" stopColor="#e3f4ee" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="sky" x2=".8" y2="1">
          <stop stopColor="#bde9e2" />
          <stop offset="1" stopColor="#fff5d7" />
        </linearGradient>
        <path
          id="pine"
          d="M0 0l-4 10h2l-5 9h3l-6 11h9v5h2v-5h9L4 19h3l-5-9h2Z"
        />
      </defs>
      <path fill="url(#sky)" d="M0 0h640v150H0z" />
      <circle cx="451" cy="57" r="37" fill="#fff9d5" />
      <path
        fill="white"
        opacity=".65"
        d="M244 46q8-8 20-6q12-19 29-5q17-3 24 11ZM500 25q7-7 15-5q8-15 21-6q22 0 25 11Z"
      />
      <path
        fill="#acdace"
        d="M0 130L180 80 220 88 313 45 329 51 343 45 410 82 467 75 560 42 640 70V150H0Z"
      />
      <path
        fill="#80c4b8"
        d="M0 150L272 82 330 100 398 68 437 90 526 59 643 89V150Z"
      />
      <path
        fill="#51a698"
        d="M105 150L306 110 359 115 455 85 495 91 550 61 580 68 640 42V150Z"
      />
      <path
        fill="#2d877a"
        d="M157 150Q292 120 353 129L430 110 475 107 538 65 572 87 640 69V150Z"
      />
      <path fill="#17635c" d="M245 150Q353 128 401 139Q527 129 640 77V150Z" />
      {Array.from({ length: 68 }, (_, i) => {
        let x = 365 + i * 4.4,
          s =
            (0.25 + 0.85 * Math.pow(x / 645, 6)) *
            (0.45 + ((i * 73) % 19) / 18);
        return (
          <use
            key={i}
            href="#pine"
            fill={i % 3 ? "#17635c" : "#206e64"}
            transform={
              "translate(" +
              x +
              " " +
              (150 - 65 * Math.pow((x - 365) / 280, 2) - 30 * s) +
              ") scale(" +
              s +
              ")"
            }
          />
        );
      })}
      <path
        d="M312 150Q395 117 447 123T488 100Q479 91 515 88T538 65"
        fill="none"
        stroke="#fffaca"
        strokeWidth="2"
        strokeDasharray="5 5"
      />
      <path stroke="#164c46" strokeWidth="2" d="M538 66V22" />
      <path
        fill="#fb8450"
        d="M539 22q8-4 16 0t17-1l-6 9 5 7q-10 4-17 0t-15 0Z"
      />
      <path
        fill="none"
        stroke="#2e665f"
        strokeWidth="1.5"
        d="M380 27q6 0 8 5q2-5 8-5m8 12q4 0 6 4q2-4 6-4m-51 2q4 0 6 4q2-4 6-4"
      />
      <path fill="url(#mist)" d="M0 0H340V150H0Z" />
    </svg>
  );
}
