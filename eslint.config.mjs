import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import prettier from "eslint-config-prettier/flat";

export default defineConfig([
    // Next.js rules: React, hooks, accessibility, <Link> / <Image> usage and Core Web Vitals
    ...nextVitals,

    // Unused code is what you asked for. Names starting with "_" are allowed to stay unused on purpose
    // (for example a callback argument that has to be there but is not needed).
    {
        rules: {
            "no-unused-vars": [
                "warn",
                { args: "after-used", argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none" },
            ],
        },
    },

    // These three come from the React Compiler rule set that eslint-config-next turns on as errors. This project does
    // not use the React Compiler, and the patterns they flag work fine here (reading localStorage after mount so the
    // server and client first render match, and dnd-kit's drag-handle props). They stay visible as warnings.
    {
        rules: {
            "react-hooks/set-state-in-effect": "warn",
            "react-hooks/refs": "warn",
            "react-hooks/immutability": "warn",
        },
    },

    // Must stay last: turns off every ESLint rule that would fight with Prettier over formatting
    prettier,

    globalIgnores([".next/**", "out/**", "build/**", "node_modules/**", "public/**", "next-env.d.ts"]),
]);
