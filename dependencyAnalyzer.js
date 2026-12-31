// npm install @babel/parser -> @babel/parser reads JavaScript and JSX code and breaks its structure into information our server can examine.

import { parse } from "@babel/parser";  // babel reads JavaScript code and recognizes its structure.
import { readProjectFile } from "./repository.js"; // imported this to read files from the project folder. 
import path from "node:path"; // handles file/folder paths -> by this we can join paths, get file names with extensions.


// only give list of dependencies in the file and reads the present file.
export async function analyzeFileImports(relativePath, target = "ui") { // relativePath is the file location, such as src/App.jsx. target chooses ui/mcp, default is ui.
  const file = await readProjectFile(relativePath, target); // readProjectFile reads the file from the project folder and returns its content and path. It also checks that the file is allowed and not too big.

  if (!/\.(js|jsx|mjs|cjs)$/i.test(file.path)) { // This checks if the file has a JavaScript/ JSX extension. 
    throw new Error("Please select a JavaScript or JSX file.");
  }

  const ast = parse(file.content, { // AST means Abstract Syntax Tree. It is a structured representation of the code that Babel creates.
    sourceType: "unambiguous", // tells babel to figure out to detect the module type.
    plugins: ["jsx"], // tells babel to understand JSX syntax.
  });

  const dependencies = []; // puts all the dependencies we find in this array. 

  for (const node of ast.program.body) {  // node is each piece of code in the file. ast.program.body is an array of all the pieces of code in the file. 
    if (
      node.type === "ImportDeclaration" ||   // import Card from "./Card"
      node.type === "ExportNamedDeclaration" ||     // export { Card } from "./Card"
      node.type === "ExportAllDeclaration"          // export * from "./Card"
    ) {
      if (node.source) {          // checks whether the statement refers to another module. import Card from "./Card"; -> node.source.value is "./Card"
        dependencies.push({
          source: node.source.value,
          kind: node.source.value.startsWith(".")
            ? "relative"   // true
            : "package-or-alias",   // false
          type: node.type,
          resolvedPath: await resolveLocalImport(
            node.source.value,
            file.path,
            target,
         ), // resolvedPath is the actual path of the imported module. 
        });
      } // source: "./Card" kind: "relative" type: "ImportDeclaration"
    }
  }

  return {
    file: file.path,
    dependencies,
  };
}  /* {
  "file": "src/App.jsx",
  "dependencies": [
    {
      "source": "./Card",
      "kind": "relative",
      "type": "ImportDeclaration"
    },
    .
    .
    . if there are more imports, they will be listed here. and these are the dependencies of the file.
  ]
} */







// Is code ka main kaam hai import ke peeche actual file ko find karna -> only path
async function resolveLocalImport(importerPath, source, target) { // importerPath is the path of the file that contains the import statement. source is the path of the imported module. target is the project folder (ui/mcp).
  if (!source.startsWith("./") && !source.startsWith("../")) {
    return null;
  }

  const extensions = [".js", ".jsx", ".mjs", ".cjs"]; // supported file extensions.

  const basePath = path.posix.normalize( // normalizes the path to use forward slashes (/) instead of backslashes (\) for cross-platform compatibility. 
    path.posix.join(  // join() folder aur imported path ko combine karta hai. folder -> src and source -> ./Card. join() returns src/Card. 
      path.posix.dirname(importerPath.replaceAll("\\", "/")), // importerPath.replaceAll : src\App.jsx -> src/App.jsx. In path.posix.dirname, dirname returns the folder name of a path. 
      source,
    ),
  );

  if (basePath === ".." || basePath.startsWith("../")) {
    return null;
  } // .. means going 1 folder up. if basepath is .. or starts with ../, it means the import is outside the project folder, so we return null.

  const extension = path.posix.extname(basePath).toLowerCase(); // extname returns the extension of the file. If basePath is src/Card.jsx, extname returns .jsx. 

  if (extension && !extensions.includes(extension)) {
    return null;
  } 

  const candidates = extension
    ? [basePath]
    : [
        ...extensions.map((ext) => `${basePath}${ext}`),
        ...extensions.map((ext) => `${basePath}/index${ext}`),
      ]; // if the import statement does not have an extension, we try to find the file by adding supported extensions and also check for index files in folders. For example, if basePath is src/Card, we will check for src/Card.js, src/Card.jsx, src/Card/index.js, src/Card/index.jsx, etc.

  for (const candidate of candidates) {
    try {
      const file = await readProjectFile(candidate, target);
      return file.path;
    } catch (error) {
      if (error.code !== "ENOENT" && error.code !== "ENOTDIR") {
        throw error;
      }
    }
  }

  return null;
}
//path find out karna, extension find out karna, readProjectFile ko call karna, agar file mil jaaye to return karna its path. return its path as file.path





// main work is to find how multiple files are connected through imports. nested files are one of example.
export async function analyzeDependencyGraph(relativePath,target = "ui") { // relativepath tells us which file to start from.
  const maxDepth = 3; // It can follow imports up to 3 levels deep. 0 to 3
  const maxFiles = 50; // It can schedule a maximum of 50 files for analysis.

  const normalize = (value) => value.replaceAll("\\", "/"); // "\" -> "/"

  const queue = [ // is a waiting list of files that need to be analyzed.
    { file: normalize(relativePath), depth: 0 }, //   { file: "src/App.jsx", depth: 0  (starting pt)}
  ];

  const visited = new Set([normalize(relativePath)]); // visited remembers files that have already been scheduled.
  const skipped = new Set(); // 	Files left out because of limits
  const files = [];    // 	Successfully analyzed files
  const errors = [];   //   Problems found while analyzing files

  while (queue.length > 0) { //  Keep running while there are files waiting in the queue.
    const current = queue.shift();  // shift() removes the first item from the queue and gives it to current.

    try {
      const result = await analyzeFileImports(
        current.file, // if current file is src/App.jsx -> analyzeFileImports("src/App.jsx", ui)
        target, // this will call prev func that func reads App.jsx and its imports
      );

      files.push({
        file: result.file, // src/App.jsx
        depth: current.depth,
        dependencies: result.dependencies,
      });

      for (const dependency of result.dependencies) {
        if (!dependency.resolvedPath) {
          continue;
        }

        const nextFile = normalize(dependency.resolvedPath);

        if (visited.has(nextFile)) {
          continue;
        }

        if (
          current.depth >= maxDepth ||
          visited.size >= maxFiles
        ) {
          skipped.add(nextFile);
          continue;
        }

        visited.add(nextFile);

        queue.push({
          file: nextFile,
          depth: current.depth + 1,
        });
      }
    } catch (error) {
      errors.push({
        file: current.file,
        message: error.message,
      });
    }
  }

  return {
    startingFile: relativePath,
    files,
    errors,
    skipped: [...skipped].filter(
      (file) => !visited.has(file),
    ),
  };
}
/* analyzeDependencyGraph() finds how your project files are connected through imports.

For example, in Narziss
- App.jsx imports Navbar.jsx and ProductPage.jsx.
- Navbar.jsx imports Logo.jsx.
- ProductPage.jsx imports ProductCard.jsx.
The function does this
1. Takes a starting file.
2. Reads its imports using analyzeFileImports().
3. Saves the results in files.
4. Adds newly discovered local files to queue.
5. Checks those files one by one.
6. Uses visited to avoid checking the same file twice.
7. Stops following imports beyond depth 3 or 50 scheduled files.
8. Records any errors and skipped files.
9. Returns the collected dependency information.
In easiest words — it opens one file, finds which files it imports, opens those files, finds their imports, and keeps repeating within the limits. */