// Generate the Kit client for the ReliefVault program from its Anchor IDL.
// Run after `anchor build`: bun run codegen
import { readFileSync, copyFileSync } from 'node:fs';
import { createFromRoot } from 'codama';
import { rootNodeFromAnchor } from '@codama/nodes-from-anchor';
import renderVisitor from '@codama/renderers-js';

const idlPath = new URL('../../target/idl/reliefvault.json', import.meta.url);
copyFileSync(idlPath, new URL('../../idl/reliefvault.json', import.meta.url));
const idl = JSON.parse(readFileSync(idlPath, 'utf8'));
const codama = createFromRoot(rootNodeFromAnchor(idl));
await codama.accept(
  renderVisitor(new URL('..', import.meta.url).pathname, {
    generatedFolder: 'src/generated/reliefvault',
    syncPackageJson: false,
    deleteFolderBeforeRendering: true,
  }),
);
console.log('Generated src/generated/reliefvault');
