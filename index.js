//SDK let us create server and tools. Zod validates the input and output of our tools. We use it to make sure the data we send to Codex is in the right format.


import { McpServer } from "@modelcontextprotocol/server"; //Brings in McpServer from the MCP package. We need it to create our server.
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio"; //Brings in the local communication method. Codex and our server will use it to talk to each other.
import * as z from "zod/v4";// Brings in Zod. We’ll use it to describe what information a tool can receive. Here, the tool doesn’t need any information from Codex.

import fs from "node:fs/promises"; //gives the server Node.js tools for looking at folders and files.
import { getRepositoryRoot } from "./repository.js"; // imported

import { readProjectFile, findProjectFiles } from "./repository.js";
import { analyzeFileImports } from "./dependencyAnalyzer.js";

import {
  analyzeDependencyGraph,
} from "./dependencyAnalyzer.js";
import { getFunctionContext } from "./functionContext.js";

import { analyzeUiFields, analyzeUiDataCalls, buildUiDataReport } from "./uiAnalyzer.js";
import { compareApiContracts } from "./gapAnalyzer.js";




//orchaster?
//guardrail!






const server = new McpServer({ //Creates our MCP server and saves it in a variable called server. The { starts the server’s settings.
  name: "narziss-mcp-server",
  version: "1.0.0", //identifier
});

//Flow: user talks to Codex -> Codex talks to our server -> our server talks back to Codex -> Codex talks back to the user
// user talks => ai model + client (AI decides which tool to use and what input we need to give to the tool inside server)
// mcp server talks to tool => tool does work and returns output to mcp server => mcp server returns output to ai model + client => ai model + client returns output to user
// user -> codex(A.I) -> mcp server -> tool -> mcp server -> codex(A.I) -> user



server.registerTool( //This tells the MCP server: “Register a tool that Codex can use.” The tool’s details and what it does are given in the lines that follow.
  "project_overview", //Tool name. useful for codex to use via name.
  {
    description: "List the top-level items in the configured project folder.", //Explains the tool’s purpose so Codex can decide when it may be useful.
    inputSchema: z.object({ //Describes the information the tool expects. The empty {} means it expects no input.
    target: z
    .enum(["mcp", "ui"])
    .default("mcp")
    .describe("Which project folder to list."),
    })
  },

  
  async ({target}) => { // use: decide what tool does when codex calls it. () means no input recieved.
     const root = await getRepositoryRoot(target); // This asks our helper for the project folder’s location. The helper looks for the setting named NARZISS_REPO_ROOT.
     const excluded = new Set([".git", "node_modules", ".qa", "dist", "build"]); // This makes a list of folders to leave out
     const entries = await fs.readdir(root, { withFileTypes: true }); // This asks Node.js to look inside the project folder. It gives us the names of the items and tells us whether each one is a file or folder.

    const items = entries // This begins creating a new list called items. It will contain the names of file and folder we want to show Codex.
       .filter(
         (entry) =>
           !excluded.has(entry.name) && // means “keep it if its name is not in the excluded list.”
           !entry.name.toLowerCase().startsWith(".env"), // means “also leave out names beginning with .env,”
      ) 
       .map((entry) =>
         `${entry.isDirectory() ? "[folder]" : "[file]"} ${entry.name}`, // entry.isDirectory() checks whether the item is a folder. The ? and : mean “use [folder] if yes; otherwise use [file].”
       )
       .sort(); //puts labels in alphabetical order. 

     const projectFolder = root.split(/[\\/]/).filter(Boolean).pop(); // This gets just the final folder name from the full path. For example, from C:\Projects\Narziss, it gets Narziss.

     return {
       content: [ //content means the the info we will send back to Codex. It’s an array, which means we can send multiple pieces of information.
         {
           type: "text", // defined type
           text: JSON.stringify({ projectFolder, items }, null, 2),
         },
       ],
     };
   },
);




server.registerTool(
  "read_project_file",
  {
    description: "Read one allowed text file from the configured project folder.", // tool purpose
    inputSchema: z.object({
      relativePath: z //This field will contain the path to the file Codex wants to read.
        .string()
        .describe("The file path relative to the project folder."),
      target: z
         .enum(["mcp", "ui"])
         .default("mcp")
         .describe("Which Project folder contains the file.")
    }),
  },

  async ({ relativePath, target }) => { // This is the function that runs when Codex uses the tool. takes the relativePath value that user and Codex gave to server.
    const file = await readProjectFile(relativePath, target);

    return {
      content: [
        {
          type: "text",
          text: `File: ${file.path}\n\n${file.content}`,
        },
      ],
    };
  },
);




server.registerTool(
  "find_project_files",
  {
    description: "Find project files by matching part of a file name.",
    inputSchema: z.object({
      searchText: z
        .string()
        .describe("A file name or part of a file name to search for."),
      target: z
         .enum(["mcp", "ui"])
         .default("mcp")
         .describe("Which Project folder to search.")
    }),
  },
  async ({ searchText, target }) => {
    const matches = await findProjectFiles(searchText, target);

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(matches, null, 2), // - null: no custom replacer; include the values as they are.- 2: indent the JSON with two spaces so it’s easier to read.
        },
      ],
    };
  },
);




// Read package.json of mcp/ui, converts to js object. Extracts name, version, scripts, dependencies, and devDependencies. Converts summary into json text and returns it to Codex.  
server.registerTool(
  "dependency_overview",
  {
    description:
      "Read a project's package.json and list its scripts and direct dependencies.",
    inputSchema: z.object({
      target: z
        .enum(["mcp", "ui"])
        .default("mcp")
        .describe("Which project folder to inspect."),
    }),
  },
  async ({ target }) => { // targe can be ui or mcp. This function will read the package.json file in the specified project folder and return a summary of its contents.
    const file = await readProjectFile("package.json", target);
    const packageData = JSON.parse(file.content); // parse converts text in js object.

    const summary = {
      name: packageData.name,
      version: packageData.version,
      scripts: packageData.scripts ?? {},
      dependencies: packageData.dependencies ?? {},
      devDependencies: packageData.devDependencies ?? {},
    };

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(summary, null, 2),
        },
      ],
    };
  },
);




//read file path and source code, find imports and re-exports, register them as dependencies and return them to Codex as json.
server.registerTool(
  "analyze_file_dependencies",
  {
    description: "Find static imports and re-exports in a JavaScript or JSX file.",
    inputSchema: z.object({ // takes path and target as input. 
      relativePath: z 
        .string()
        .describe("File path relative to the selected project folder."),
      target: z
        .enum(["mcp", "ui"])
        .default("ui")
        .describe("Which project folder contains the file."),
    }),
  },

  async ({ relativePath, target }) => {
    const result = await analyzeFileImports(relativePath, target);

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(result, null, 2),
        },
      ],
    };
  },
);




//index.js receives the request, analyzeDependencyGraph() reads file through our analyzer. it finds the other files which are imported in that particular file.
//Rate limiting to read max files, return to codex.
server.registerTool(
  "analyze_dependency_graph",
  {
    description:
      "Trace local JavaScript dependencies across multiple project files.",

    inputSchema: z.object({
      relativePath: z
        .string()
        .describe("Starting file path relative to the project."),

      target: z
        .enum(["mcp", "ui"])
        .default("ui")
        .describe("Which project to analyze."),
    }),
  },

  async ({ relativePath, target }) => {
    const result = await analyzeDependencyGraph(
      relativePath,
      target,
    );

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(result, null, 2),
        },
      ],
    };
  },
);




server.registerTool(
  "get_function_context",
  {
    description: "Read a named top-level function and its line numbers.",
    inputSchema: z.object({
      relativePath: z.string().describe("Path to the project file."),
      functionName: z.string().describe("Name of the function to read."),
      target: z.enum(["mcp", "ui"]).default("ui"),
    }),
  },
  async ({ relativePath, functionName, target }) => {
    const result = await getFunctionContext( // functionContext.js finds the function and returns its code
      relativePath,
      functionName,
      target,
    );

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(result, null, 2),
        },
      ],
    };
  },
);




//ui starts 
server.registerTool(
  "analyze_ui_fields",
  {
    description: "Find form fields in a storefront React file.",
    inputSchema: z.object({
      relativePath: z.string().describe("Path to a React file in the UI project."),
    }),
  },

  async ({ relativePath }) => {
    const result = await analyzeUiFields(relativePath);

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(result, null, 2),
        },
      ],
    };
  },
);




server.registerTool(
  "analyze_ui_data_calls",
  {
    description: "Find common API and browser storage calls in a UI file.",
    inputSchema: z.object({
      relativePath: z.string().describe("Path to a storefront source file."),
    }),
  },
  async ({ relativePath }) => {
    const result = await analyzeUiDataCalls(relativePath);

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(result, null, 2),
        },
      ],
    };
  },
);






server.registerTool(
  "build_ui_data_report",
  {
    description: "Collect form fields and API calls from selected UI files.",
    inputSchema: z.object({
      relativePaths: z
        .array(z.string())
        .min(1)
        .max(20)
        .describe("File paths relative to the storefront folder."),
    }),
  },
  async ({ relativePaths }) => {
    const report = await buildUiDataReport(relativePaths);

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(report, null, 2),
        },
      ],
    };
  },
);






const routeSchema = z.object({
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
  path: z.string().startsWith("/"),
  evidence: z.string(),
});

server.registerTool(
  "detect_api_gaps",
  {
    description:
      "Compare UI API requirements with a backend route inventory.",

    inputSchema: z.object({
      uiRequests: z.array(routeSchema),
      backendRoutes: z.array(routeSchema),
      backendInventoryComplete: z.boolean().default(false),
    }),
  },

  async ({
    uiRequests,
    backendRoutes,
    backendInventoryComplete,
  }) => {
    const result = compareApiContracts(
      uiRequests,
      backendRoutes,
      backendInventoryComplete,
    );

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(result, null, 2),
        },
      ],
    };
  },
);

const transport = new StdioServerTransport(); //Creates the local communication connection and saves it in a variable named transport.
await server.connect(transport); //Connects our server to that communication method

console.error("Narziss MCP server connected over stdio.");