import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    env: {
      NODE_ENV: "test",
      MONGODB_URI: "mongodb://127.0.0.1:27017/docpilot_test",
      JWT_SECRET: "test-secret-test-secret-test-secret-test-secret-1234",
      GROQ_API_KEY: "",
      ANTHROPIC_API_KEY: "",
      OPENAI_API_KEY: "",
    },
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 20000,
  },
});
