import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { readFile, writeFile } from 'node:fs/promises';
import { TARGETS, main, renderOne } from '../../scripts/render-static-images.mjs';

vi.mock('node:fs/promises', () => ({ readFile: vi.fn(), writeFile: vi.fn() }));
vi.mock('sharp', () => ({ default: vi.fn() }));

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const script = join(root, 'scripts/render-static-images.mjs');
const originalArgv = [...process.argv];
const originalExitCode = process.exitCode;

/** A sharp() pipeline stub that records every call. */
const pipeline = (out: Buffer | Error = Buffer.from('PNG')) => {
  const calls: Array<[string, unknown[]]> = [];
  const chain: any = {};
  for (const name of ['resize', 'png']) {
    chain[name] = (...args: unknown[]) => {
      calls.push([name, args]);
      return chain;
    };
  }
  chain.toBuffer = async () => {
    if (out instanceof Error) throw out;
    return out;
  };
  return { chain, calls };
};

let log: ReturnType<typeof vi.spyOn>;
let error: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  log = vi.spyOn(console, 'log').mockImplementation(() => {});
  error = vi.spyOn(console, 'error').mockImplementation(() => {});
  process.exitCode = undefined;
});

afterEach(() => {
  process.argv = [...originalArgv];
  process.exitCode = originalExitCode;
});

describe('TARGETS', () => {
  it('maps both SVG sources to their PNG outputs', () => {
    expect(TARGETS).toEqual([
      { src: join(root, 'public/apple-touch-icon.svg'), out: join(root, 'public/apple-touch-icon.png'), width: 180, height: 180 },
      { src: join(root, 'public/og-default.svg'), out: join(root, 'public/og-default.png'), width: 1200, height: 630 },
    ]);
  });
});

describe('renderOne', () => {
  it('rasterises the SVG at 384 dpi, resizes to cover, and writes a max-compression PNG', async () => {
    const svg = Buffer.from('<svg/>');
    vi.mocked(readFile).mockResolvedValue(svg as any);
    const { chain, calls } = pipeline(Buffer.from('PNGDATA'));
    vi.mocked(sharp).mockReturnValue(chain);
    await renderOne({ src: '/p/in.svg', out: `${root}/public/x.png`, width: 10, height: 20 });
    expect(readFile).toHaveBeenCalledWith('/p/in.svg');
    expect(sharp).toHaveBeenCalledWith(svg, { density: 384 });
    expect(calls).toEqual([
      ['resize', [10, 20, { fit: 'cover' }]],
      ['png', [{ compressionLevel: 9, adaptiveFiltering: true }]],
    ]);
    expect(writeFile).toHaveBeenCalledWith(`${root}/public/x.png`, Buffer.from('PNGDATA'));
    expect(log).toHaveBeenCalledWith('  ✓ public/x.png  (10×20)');
  });

  it('does not write when rendering fails', async () => {
    vi.mocked(readFile).mockResolvedValue(Buffer.from('<svg/>') as any);
    vi.mocked(sharp).mockReturnValue(pipeline(new Error('bad svg')).chain);
    await expect(renderOne({ src: 's', out: 'o', width: 1, height: 1 })).rejects.toThrow('bad svg');
    expect(writeFile).not.toHaveBeenCalled();
  });
});

describe('main', () => {
  it('renders every target and leaves the exit code alone', async () => {
    vi.mocked(readFile).mockResolvedValue(Buffer.from('<svg/>') as any);
    vi.mocked(sharp).mockImplementation((() => pipeline().chain) as any);
    await main();
    expect(log.mock.calls.map((c: unknown[]) => c[0])).toEqual([
      'Rendering brand bitmaps from SVG sources …',
      '  ✓ public/apple-touch-icon.png  (180×180)',
      '  ✓ public/og-default.png  (1200×630)',
    ]);
    expect(writeFile).toHaveBeenCalledTimes(2);
    expect(process.exitCode).toBeUndefined();
  });

  it('reports a failed target, sets exit code 1 and still renders the rest', async () => {
    vi.mocked(readFile)
      .mockRejectedValueOnce(new Error('ENOENT: missing svg'))
      .mockResolvedValueOnce(Buffer.from('<svg/>') as any);
    vi.mocked(sharp).mockImplementation((() => pipeline().chain) as any);
    await main();
    expect(error).toHaveBeenCalledWith(
      `  ✗ failed to render ${join(root, 'public/apple-touch-icon.png')}:`,
      'ENOENT: missing svg',
    );
    expect(writeFile).toHaveBeenCalledTimes(1);
    expect(writeFile).toHaveBeenCalledWith(join(root, 'public/og-default.png'), Buffer.from('PNG'));
    expect(process.exitCode).toBe(1);
  });
});

describe('entry guard', () => {
  it('runs main when the file is the entry point', async () => {
    vi.resetModules();
    const fs = await import('node:fs/promises');
    const fresh = (await import('sharp')).default;
    vi.mocked(fs.readFile).mockResolvedValue(Buffer.from('<svg/>') as any);
    vi.mocked(fresh).mockImplementation((() => pipeline().chain) as any);
    process.argv = [process.argv[0], script];
    await import('../../scripts/render-static-images.mjs');
    expect(fs.writeFile).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledWith('Rendering brand bitmaps from SVG sources …');
  });

  it('does nothing when the file is only imported', async () => {
    vi.resetModules();
    const fs = await import('node:fs/promises');
    process.argv = [process.argv[0], '/elsewhere.mjs'];
    await import('../../scripts/render-static-images.mjs');
    expect(fs.readFile).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });
});
