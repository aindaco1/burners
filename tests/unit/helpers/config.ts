import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseWranglerConfig } from '../../../scripts/lib/wrangler-config.mjs';

export function readWorkerConfig(name = 'wrangler.toml') {
  return parseWranglerConfig(readFileSync('worker/' + name, 'utf8'));
}

// Use the same Ruby YAML parser as the site, including anchors in staging.yml.
export function readYaml(file: string) {
  return JSON.parse(execFileSync('ruby', [
    '-ryaml', '-rjson', '-e',
    'puts JSON.generate(YAML.safe_load(File.read(ARGV.fetch(0)), aliases: true))',
    file
  ], { encoding: 'utf8' }));
}
