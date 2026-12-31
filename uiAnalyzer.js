import { parse } from "@babel/parser"; // parse comes from BAbel parser. React code ka structure samajhne mein help karta hai.
import { readProjectFile } from "./repository.js"; // read file

export async function analyzeUiFields(relativePath) { 
  const file = await readProjectFile(relativePath, "ui"); // if we give login path to server it will read login page from ui.

  const ast = parse(file.content, { // parse tumhare code ko AST (Abstract Syntax Tree) mein convert karta hai.
    sourceType: "unambiguous", // file ka content milega with either its module or whatever with its plugiin.
    plugins: ["jsx"],
  });

  const fields = []; // arr for input fields in react code that will be stored here.

  function visit(node) { // visit() checks different parts of code.
    if (!node || typeof node !== "object") return; // if any part is empty it will be skipped, if any part is not object it will be skipped too.

    if (node.type === "JSXOpeningElement") {
      const tag = node.name.name; // these 2 lines identify jsx element in react. name of jsx element will be stored in tag eg-> input

      if (["input", "select", "textarea"].includes(tag)) { //checking for jsx element in tag eg -> <input name="email" type="email" required />
        const attributes = {}; // name="email", type="email", required are attributes stored 

        for (const attribute of node.attributes) {
          if (attribute.type !== "JSXAttribute") continue;
          const name = attribute.name.name; // this gets name of attribute, name type required placeholder etc. 

          if (!["name", "type", "id", "required", "placeholder"].includes(name)) {
            continue; // stores only attributes not classname. chooses imp attributes.
          }

          if (!attribute.value) {                                   // jsx me attribute ka name aur sometimes has value too. 
            attributes[name] = true;                                // if a name hasn't any val it will be marked as true as its compulsory to have value
          } 
          else if (attribute.value.type === "StringLiteral") {      // checks if val is in string format.
            attributes[name] = attribute.value.value;               // it will save the value in object. value.value -> babel keeps actual value in object -> attribute.value = {type: "", value=""}
          } 
          else {  // if value is in Js expression like -> <input required={isRequired} /> -> where we dont know the value is true or false.
            attributes[name] = {
              expression: file.content.slice(                       // slice copies code
                attribute.value.start,                              // {required: {expression: "{isRequired}"}}
                attribute.value.end,
              ),
            };
          }
        }

        fields.push({      // fields we get is stored in arr
          element: tag,                  // input
          line: node.loc.start.line,     // line in which code is written in ui file
          attributes,                    // attributes like name type with thier values.
        });
      }
    }

    // to search deeper: React code ke andar elements nested ho sakte hain.
    for (const [key, value] of Object.entries(node)) {
      if (["loc", "comments", "extra"].includes(key)) continue;

      if (Array.isArray(value)) {
        value.forEach(visit);
      } else if (value && typeof value === "object") {
        visit(value);
      }
    }
  }

  visit(ast.program); // visit() khud ko dobara call karke andar ke elements bhi check karta hai. recursion 

  return {
    file: file.path,
    fields,
  };
}

/* 
1. readProjectFile() React file read karta hai taaki code mil sake.
2. parse() code ko AST mein convert karta hai taaki Babel uska structure samajh sake.
3. visit() code mein form fields search karta hai, jaise input, select, textarea.
4. attributes har field ki details save karta hai, jaise email, password aur required.
5. fields.push() details aur line number list mein rakhta hai, taaki Codex samajh sake ki UI mein kaunsa data chahiye. 

1. Understand → React code ka structure samajhkar form fields identify karta hai.
2. Extract → Har field ka name, type, required status aur line number nikalta hai.
3. Purpose → Codex ko ye details milti hain, jisse woh backend aur database ki planning kar sakta hai.
*/







/*
fetch("/api/products");
localStorage.setItem("cart", "items");

Your MCP server needs to find out
- Where is the frontend calling an API?
- Where is it storing data in the browser?
- On which line is it happening?
analyzeUiDataCalls() finds all these things in a selected file.
 */

export async function analyzeUiDataCalls(relativePath) {
  const file = await readProjectFile(relativePath, "ui");

  const ast = parse(file.content, { // Suppose your file contains -> fetch("/api/products"). struct is AST.
    sourceType: "unambiguous",      // Babel breaks it into a structure -> - This is a function call. Its name is fetch. Its input is "/api/products".
    plugins: ["jsx"],
  });

  const calls = [];  // calls = [{ category: "api", call: "fetch" }, ...]; -> array of api calls

  function getName(node) { // node means one small part of the code.
    if (!node) return "";

    if (node.type === "Identifier") { // fetch("/api/products"); fetch is identifier
      return node.name;
    }

    if (                                    // suppose we have -> axios.get("/products"); axios is object and get is the property of it. func join them with dot.
      node.type === "MemberExpression" &&   // Checks whether something is accessed using a property.
      !node.computed                        // Checks whether the property is written using dot notation.
    ) {
      return `${getName(node.object)}.${getName(node.property)}`; // we will get "axios.get"
    }

    return "";
  }

  function visit(node) {                               // This function explores the every part of code with the help of visit().
    if (!node || typeof node !== "object") return;     // skips line which aren't objects or simply doesn't exist.

    if (node.type === "CallExpression") {              // CallExpression means a function is being called. eg-> fetch("/products"); axios.get("/cart"); localStorage.getItem("token");
      const name = getName(node.callee);               // callee means func -> fetch , axios.get, localStorage.getItem

      const isApiCall =
        ["fetch", "window.fetch", "axios"].includes(name) ||
        /^(axios|api|apiClient)\.(get|post|put|patch|delete)$/.test(name);  // identify if it is a api call ans in true/false

      const isStorageCall =
        /^(window\.)?(localStorage|sessionStorage)\.(getItem|setItem|removeItem)$/.test(name); // identify if it is a storage call ans in true/false

      if (isApiCall || isStorageCall) {
        calls.push({
          category: isApiCall ? "api" : "storage", // api
          call: name,                              // fetch
          line: node.loc.start.line,               // 24
          literalArgument:                        
            node.arguments[0]?.type === "StringLiteral" // arguments[0] means the first input given to fetch()
              ? node.arguments[0].value.split("?")[0]   // cuts str at ? and takes first part
              : null,
        });
      }
    }

    // for nested apis/ storage
    for (const [key, value] of Object.entries(node)) {
      if (["loc", "extra", "comments"].includes(key)) continue;

      if (Array.isArray(value)) {
        value.forEach(visit);
      } else if (value && typeof value === "object") {
        visit(value);
      }
    }
  }

  visit(ast.program);

  return {
    file: file.path,   // return file of path being inspected and calls of apis and storage
    calls,
  };
}
/* 
1. Reads the file — Opens the selected React file using readProjectFile().
2. Understands the code — Uses Babel's parse() to understand its structure.
3. Finds API calls — Detects calls like fetch() and axios.get().
4. Finds storage calls — Detects localStorage and sessionStorage usage.
5. Returns results — Gives Codex the file path, detected calls, and line numbers.
*/




// combined report of 2 func 
export async function buildUiDataReport(relativePaths) {
  const reports = [];

  for (const relativePath of relativePaths) {
    try {
      const fieldReport = await analyzeUiFields(relativePath);
      const callReport = await analyzeUiDataCalls(relativePath);

      reports.push({
        file: fieldReport.file,
        fields: fieldReport.fields,
        calls: callReport.calls,
      });
    } catch (error) {
      reports.push({
        file: relativePath,
        error: error.message,
      });
    }
  }

  return reports;
}