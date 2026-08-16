import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "out/**",
      "build/**",
      "next-env.d.ts",
      // server.js to plik CommonJS dla Phusion Passenger (cPanel) —
      // celowo używa `require()`, nie podlega regułom TS/ESM.
      "server.js",
      // Foldery deployment-only / archiwalne — trzymane do referencji,
      // nie wchodzą do buildu i nie podlegają regułom ESLint:
      //   _deploys/        — paczki ZIP gotowe do uploadu
      //   _legacy-wordpress/ — kopie zrzutów z legacy Divi/WP
      //   _uploads/        — surowe assety przed integracją
      //   _recon/          — raporty audytu
      "_deploys/**",
      "_legacy-wordpress/**",
      "_uploads/**",
      "_recon/**",
      // Worktree'y Claude Code — robocze KOPIE repo (stary stan kodu).
      // Bez tego `npm run lint` zglasza bledy z nieaktualnych plikow, co od
      // 2026-08-14 TWARDO blokuje deploy (bramka ESLint w scripts/deploy.sh).
      ".claude/**",
    ],
  },
];

export default eslintConfig;
