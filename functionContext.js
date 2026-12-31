import { parse } from "@babel/parser";
import { readProjectFile } from "./repository.js";

export async function getFunctionContext(
  relativePath, // location of file
  functionName, // name of func
  target = "ui", // by default
) {
  const file = await readProjectFile(relativePath, target); 

  const ast = parse(file.content, {  //file.content is content of file
    sourceType: "unambiguous",
    plugins: ["jsx"],
  }); // parse understand struct

  const imports = []; // Its purpose is to collect import statements.
 
  for (const statement of ast.program.body) { //This loop checks the top-level statements in the file one by one.
    if (statement.type === "ImportDeclaration") { 
      imports.push(
        file.content.slice(statement.start, statement.end),
      );
    }

    const node =
      statement.type === "ExportNamedDeclaration" ||
      statement.type === "ExportDefaultDeclaration"
        ? statement.declaration
        : statement;

    if (!node) continue; // skip empty nodes

    let match = null; 

    if (
      node.type === "FunctionDeclaration" &&
      node.id?.name === functionName
    ) {
      match = node;
    }

    if (node.type === "VariableDeclaration") {
      match = node.declarations.find(
        (declaration) =>
          declaration.id.type === "Identifier" &&
          declaration.id.name === functionName &&
          (
            declaration.init?.type === "ArrowFunctionExpression" ||
            declaration.init?.type === "FunctionExpression"
          ),
      );
    }

    if (match) {
      return {
        file: file.path,
        functionName,
        startLine: match.loc.start.line,
        endLine: match.loc.end.line,
        code: file.content.slice(match.start, match.end),
      };
    }
  }

  throw new Error(`Function "${functionName}" was not found.`);
}/*
It works in 6 steps:
1. Read file — Gets the selected project's file using readProjectFile().
2. Parse code — Babel converts the code into an AST so its structure is easier to examine.
3. Scan statements — Checks the top-level code one statement at a time.
4. Find function — Matches the requested function name, including arrow functions.
5. Return details — Gives the function's code, file path, and starting and ending line numbers.
6. Handle missing function — Throws an error if the function isn't found.

*/