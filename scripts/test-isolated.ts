import { Glob, spawn } from "bun";

// Bun module mocks persist across test files. Each suite owns its mocks;
// run every suite in its own process and fail if any suite fails.
const files = [...new Glob("tests/**/*.test.ts").scanSync(".")].sort();
const concurrency = Number(process.env.TEST_CONCURRENCY ?? "2");
if (!Number.isInteger(concurrency) || concurrency < 1) {
  throw new Error(
    `TEST_CONCURRENCY must be a positive integer, got "${process.env.TEST_CONCURRENCY}"`,
  );
}

type SuiteResult = { code: number; output: string };

async function runSuite(file: string): Promise<SuiteResult> {
  const proc = spawn([process.execPath, "test", file], {
    env: { ...process.env, AGENT: "1" },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [out, err, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { code, output: out + err };
}

const suites = files.map((file) => ({
  file,
  result: Promise.withResolvers<SuiteResult>(),
}));
const queue = [...suites];

async function worker() {
  for (let suite = queue.shift(); suite; suite = queue.shift()) {
    await runSuite(suite.file).then(suite.result.resolve, suite.result.reject);
  }
}

const workers = Promise.all(Array.from({ length: concurrency }, worker));

let failed = 0;
for (const { file, result } of suites) {
  const { code, output } = await result.promise;
  console.log(`${code === 0 ? "PASS" : "FAIL"} ${file}`);
  if (code !== 0) {
    failed++;
    console.error(output);
  }
}
await workers;
console.log(`${files.length - failed}/${files.length} suites passed`);
process.exit(failed ? 1 : 0);
