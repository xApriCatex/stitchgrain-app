// APP-CHECKLIST 43ge, 43at: the robot's flows are well formed, never close the app themselves, and are all run.
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

const dir = join(__dirname, '../../../e2e/flows');
const flows = readdirSync(dir).filter(f => f.endsWith('.yaml'));
const read = (f: string) => readFileSync(join(dir, f), 'utf8');

test.each(flows)('%s names the app and leaves closing it to the Mac', f => {
  const t = read(f);
  expect(t).toMatch(/^appId: app\.stitchgrain$/m);
  expect(t).not.toMatch(/^- (stopApp|killApp|launchApp)\s*$/m);
  expect(t).not.toMatch(/clearState/);
  // 01 goes on in the app 00 left open with the photo in it; a launch there would lose the photo.
  expect((t.match(/^- launchApp:\n {4}stopApp: false$/gm) ?? []).length).toBe(f.startsWith('01-') ? 0 : 1);
  expect(t).not.toMatch(/\t/);
  // check_shots.py finds each screenshot by this exact spelling: one written another way would never be checked (43ax).
  expect((t.match(/takeScreenshot/g) ?? []).length).toBe((t.match(/^- takeScreenshot: [\w-]+$/gm) ?? []).length);
});

test('run.sh runs every flow, in order', () => {
  const list = /^FLOWS="([^"]+)"$/m.exec(readFileSync(join(dir, '../run.sh'), 'utf8'))![1].split(' ');
  expect(list).toEqual(flows.map(f => f.replace('.yaml', '')).sort());
});
