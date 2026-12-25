import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/cli.ts'],
  format: ['cjs'],
  dts: { entry: 'src/index.ts' },
  outDir: 'lib',
  platform: 'node',
  target: 'node20',
  external: ['expo'],
  clean: true,
});
