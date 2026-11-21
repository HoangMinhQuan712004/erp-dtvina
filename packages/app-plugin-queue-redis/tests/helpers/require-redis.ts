export default function requireRedis(): void {
  const port = Number(process.env.REDIS_TEST_PORT);
  if (!Number.isInteger(port) || port <= 0)
    throw new Error(
      'The redis project needs REDIS_TEST_PORT; run it through `pnpm test:redis`, which starts a disposable Redis.',
    );
}
