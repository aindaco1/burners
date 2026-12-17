// @vitest-environment node

import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readWorkerConfig, readYaml } from './helpers/config';

const workflow = readYaml('.github/workflows/preview.yml');
const { 'prepare-media': media, preview, deploy } = workflow.jobs;
const steps = [media, preview, deploy].flatMap(job => job.steps);
const dispatch = "github.event_name == 'workflow_dispatch'";
const manualMain = dispatch + " && github.ref == 'refs/heads/main'";

function action(job, name: string) {
  return job.steps.find(step => step.uses?.startsWith('actions/' + name + '@'));
}

describe('Whole Card Burners staging workflow', () => {
  it('runs only for pull requests and explicit dispatches', () => {
    expect(readdirSync('.github/workflows').filter(name => /\.ya?ml$/.test(name))).toEqual(['preview.yml']);
    // Ruby YAML 1.1 can parse the unquoted key "on" as true.
    const events = workflow.on ?? workflow.true;
    expect(Object.keys(events).sort()).toEqual(['pull_request', 'workflow_dispatch']);
    expect(events.workflow_dispatch.inputs.ref).toMatchObject({ default: 'main', required: true });
  });

  it('grants pull requests read-only access', () => {
    expect(Object.keys(workflow.jobs).sort()).toEqual(['deploy', 'prepare-media', 'preview']);
    expect(workflow.permissions).toEqual({ contents: 'read' });
    expect(preview.permissions ?? workflow.permissions).toEqual(workflow.permissions);
  });

  it('pins every external action to an immutable commit', () => {
    for (const step of steps) {
      if (step.uses) expect(step.uses).toMatch(/^[^@]+@[a-f0-9]{40}$/);
    }
  });

  it('keeps automated updates for Actions, Ruby and both npm lockfiles', () => {
    const { updates } = readYaml('.github/dependabot.yml');
    for (const [ecosystem, directory] of [['github-actions', '/'], ['bundler', '/'], ['npm', '/'], ['npm', '/worker']]) {
      expect(updates).toContainEqual(expect.objectContaining({
        'package-ecosystem': ecosystem, directory, schedule: { interval: 'monthly' }
      }));
    }
  });

  it('serializes publishes per ref without cancelling a running publish', () => {
    expect(workflow.concurrency).toEqual({ group: 'pages-${{ github.ref }}', 'cancel-in-progress': false });
  });

  it('allows repository writes only for dashboard product saves on main', () => {
    expect(media.if).toBe(manualMain + " && startsWith(inputs.reason, 'admin-store-product')");
    expect(media.permissions).toEqual({ contents: 'write' });
    expect(media.steps[0]).toMatchObject({
      env: { SAVED: '${{ inputs.ref }}' }, run: 'test "$SAVED" = "$GITHUB_SHA"'
    });
    expect(action(media, 'checkout').with.ref).toBe(media.steps[0].env.SAVED);
  });

  it('checks media before optimizing and hands the prepared revision to the build', () => {
    const check = media.steps.findIndex(step => step.id === 'media-check');
    const write = media.steps.findIndex(step => step.run?.includes('optimize-media.mjs --write --publish'));
    expect(media.steps[check].run).toContain('optimize-media.mjs --publish-check');
    expect(write).toBeGreaterThan(check);
    expect(media.steps[write].if).toBe("steps.media-check.outputs.required == 'true'");
    expect(media.steps.at(-1)).toMatchObject({
      id: 'prepared', run: 'node ./scripts/commit-publish-media.mjs',
      env: { PUBLISH_SOURCE_SHA: '${{ inputs.ref }}', PUBLISH_BRANCH: '${{ github.ref_name }}' }
    });
    expect(media.outputs.ref).toBe('${{ steps.prepared.outputs.ref }}');
  });

  it('blocks builds after failed or cancelled media preparation', () => {
    expect(preview.needs).toBe('prepare-media');
    expect(preview.if).toBe("${{ !cancelled() && (needs.prepare-media.result == 'success' || needs.prepare-media.result == 'skipped') }}");
  });

  it('builds the reviewed revision and pinned submodules without retaining credentials', () => {
    expect(action(preview, 'checkout').with).toEqual({
      ref: '${{ needs.prepare-media.outputs.ref || github.sha }}', submodules: 'recursive', 'persist-credentials': false
    });
    expect(preview.steps.find(step => step.env?.SAVED)).toMatchObject({
      if: dispatch, env: { SAVED: '${{ inputs.ref }}' }, run: 'test "$SAVED" = main || test "$SAVED" = "$GITHUB_SHA"'
    });
  });

  it('runs both clean installs and the preview checks before packaging', () => {
    const commands = preview.steps.filter(step => step.run && !step.if).map(step => step.run);
    expect(commands).toEqual([
      'npm ci', 'npm ci --prefix worker', 'cp scripts/preview.yml _config.local.yml',
      './node_modules/.bin/playwright install --with-deps --only-shell chromium',
      'npm run test:premerge'
    ]);
    expect(preview.steps.find(step => step.run?.includes('npm run test:e2e'))).toMatchObject({
      if: "github.event_name == 'pull_request'", run: 'npm run test:e2e'
    });
    const checked = preview.steps.findIndex(step => step.run === 'npm run test:premerge');
    for (const [i, step] of preview.steps.entries()) {
      if (step.uses?.startsWith('actions/upload-') || step.run?.includes('dist/catalog.json')) {
        expect(i).toBeGreaterThan(checked);
        expect(step.if).toBe(manualMain);
      }
    }
  });

  it('keeps the generated catalog separate from the public Pages package', () => {
    const catalog = preview.steps.find(step => step.run?.includes('> dist/catalog.json'));
    expect(catalog.run).toContain('./worker/src/generated/catalog-snapshot.js');
    expect(action(preview, 'upload-artifact').with).toEqual({
      name: 'catalog', path: 'dist/catalog.json', 'retention-days': 1
    });
    expect(action(preview, 'upload-pages-artifact').with.path).toBe('dist/pages');
  });

  it('requires a successful manual main build to deploy', () => {
    expect(deploy.needs).toBe('preview');
    expect(deploy.if).toBe("${{ !cancelled() && needs.preview.result == 'success' && " + manualMain + " }}");
    expect(deploy.environment.name).toBe('github-pages');
  });

  it('scopes Pages permissions to a deploy job with no checkout', () => {
    expect(deploy.permissions).toEqual({ contents: 'read', pages: 'write', 'id-token': 'write' });
    expect(action(deploy, 'checkout')).toBeUndefined();
  });

  it('refreshes only the staging Worker catalog after Pages deploys', () => {
    const deployed = action(deploy, 'deploy-pages');
    const download = action(deploy, 'download-artifact');
    expect(deploy.steps.indexOf(deployed)).toBeGreaterThanOrEqual(0);
    expect(deploy.steps.indexOf(download)).toBeGreaterThan(deploy.steps.indexOf(deployed));
    expect(download.with.name).toBe('catalog');
    const { run } = deploy.steps.at(-1);
    expect(run).toContain('curl --fail');
    expect(run).toContain('-X PUT -H "Authorization: Bearer $CATALOG_SECRET"');
    expect(run).toContain('--data-binary @catalog.json');
    const { vars } = readWorkerConfig('wrangler.staging.toml');
    expect(run.match(/https?:\/\/\S+/g)).toEqual([vars.WORKER_BASE + '/staging/catalog']);
  });

  it('exposes only the catalog secret and only to the final refresh step', () => {
    expect(deploy.steps.at(-1).env).toEqual({ CATALOG_SECRET: '${{ secrets.STAGING_CATALOG_SECRET }}' });
    expect(JSON.stringify(workflow).match(/secrets\.\w+/g)).toEqual(['secrets.STAGING_CATALOG_SECRET']);
  });

  it('passes dispatch inputs through the environment instead of interpolating shell commands', () => {
    for (const step of steps) expect(step.run ?? '').not.toMatch(/\$\{\{[^}]*\binputs\b/);
  });
});
