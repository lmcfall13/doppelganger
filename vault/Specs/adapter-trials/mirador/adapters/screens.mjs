// Screens: the app's pages. It uses Expo Router, so every .tsx file under app/src/app is a page,
// except the _layout files. A page's name is its address: folders in (brackets) are groups and
// are left out, and index is its folder. Its title is the one its folder's _layout gives it:
// <Stack.Screen name="mesa/[id]" options={{ title: 'Mesa' }} />, a <Tabs.Screen>, or an entry of the
// drawer's list, { name: 'gastos', title: 'Gastos' }. A page with no written title has its
// address as its title. Titles a page sets while it runs (`Mesa ${number}`) are data, not read.
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
const kit = await import(process.env.DG_KIT);
const { Project, Node, SyntaxKind } = kit.tsMorph;

const APP = 'app/src/app';
const root = path.join(kit.projectDir, APP);
const project = new Project({ skipAddingFilesFromTsConfig: true, compilerOptions: { jsx: 4, allowJs: false } });

function files(dir) {
  return readdirSync(dir).sort().flatMap((name) => {
    const file = path.join(dir, name);
    return statSync(file).isDirectory() ? files(file) : /\.tsx$/.test(name) ? [file] : [];
  });
}
const literal = (node) => (node && (Node.isStringLiteral(node) || Node.isNoSubstitutionTemplateLiteral(node)) ? node.getLiteralText() : undefined);
const textOf = (property) => (property && Node.isPropertyAssignment(property) ? literal(property.getInitializer()) : undefined);

await kit.main(() => {
  const all = files(root);
  // Titles each _layout gives: by a <X.Screen name="…" options={{ title: '…' }}>, or an object { name: '…', title: '…' }.
  const titles = new Map();
  const problems = [];
  for (const file of all.filter((each) => path.basename(each) === '_layout.tsx')) {
    const source = project.addSourceFileAtPath(file);
    const folder = path.dirname(file);
    const give = (name, title) => titles.set(path.join(folder, name), title);
    for (const element of source.getDescendantsOfKind(SyntaxKind.JsxSelfClosingElement)) {
      if (!/\.Screen$/.test(element.getTagNameNode().getText())) continue;
      const nameAttribute = element.getAttribute('name');
      const name = nameAttribute && Node.isJsxAttribute(nameAttribute) ? literal(nameAttribute.getInitializer()) : undefined;
      if (!name) continue;
      const options = element.getAttribute('options');
      const object = options && Node.isJsxAttribute(options) ? options.getInitializer()?.getFirstDescendantByKind(SyntaxKind.ObjectLiteralExpression) : undefined;
      const title = textOf(object?.getProperty('title'));
      if (title) give(name, title);
    }
    for (const object of source.getDescendantsOfKind(SyntaxKind.ObjectLiteralExpression)) {
      const name = textOf(object.getProperty('name'));
      const title = textOf(object.getProperty('title'));
      if (name && title) give(name, title);
    }
  }

  const screens = [];
  for (const file of all) {
    const base = path.basename(file, '.tsx');
    if (base === '_layout' || base.startsWith('+')) continue;
    const rel = path.relative(root, file).split(path.sep).join('/').replace(/\.tsx$/, '');
    // (drawer)/(tabs)/index -> /        mesa/[id]/ronda -> /mesa/[id]/ronda
    const parts = rel.split('/').filter((part) => !/^\(.*\)$/.test(part));
    if (parts.at(-1) === 'index') parts.pop();
    const address = '/' + parts.join('/');
    const source = project.addSourceFileAtPath(file);
    const exported = source.getDefaultExportSymbol()?.getDeclarations()[0];
    const component = exported && Node.isFunctionDeclaration(exported) ? exported.getName() : exported && Node.isExportAssignment(exported) ? exported.getExpression().getText() : undefined;
    if (!component) problems.push(`${APP}/${rel}.tsx has no default export with a name, so its component is not known`);
    // The title is given under the page's own name, by the _layout of the folder it is in or of one above it.
    let title;
    for (let dir = path.dirname(file); !title; dir = path.dirname(dir)) {
      title = titles.get(path.join(dir, path.relative(dir, file).replace(/\.tsx$/, '')));
      if (path.resolve(dir) === path.resolve(root)) break;
    }
    screens.push({ name: address, title: title ?? address, file: `${APP}/${rel}.tsx`, component: component ?? null });
  }
  screens.sort((a, b) => a.name.localeCompare(b.name));
  return { screens: { screens, unlisted: [], problems } };
});
