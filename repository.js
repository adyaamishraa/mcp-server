// It answers one question: "Where is the project folder?" 
// It reads the folder path from a setting, checks that the folder is real, and gives the path back. 
// If anything is wrong, it stops with a clear error message.


// why node?
// Node.js comes with some built-in tools. 
// You don't need npm install for them, they are already inside Node.

import fs from "node:fs/promises"; // Loads Node’s built-in file-system functions. use : We’ll use these to check that the project folder exists. tools to work with files and folders
import path from "node:path"; // Loads Node’s built-in path helpers. use : tools to work with folder paths


// Purpose: This function reads the NARZISS_REPO_ROOT setting, checks that it points to a real folder, and returns the clean path.
export async function getRepositoryRoot(target = "mcp") { // mcp is the default value for target. It means that if no value is provided when calling the function, it will use "mcp". 
  const envName =
    target === "ui"
      ? "NARZISS_UI_ROOT"
      : target === "mcp"
        ? "NARZISS_REPO_ROOT"
        : null;

  if (!envName) {
    throw new Error('Target must be either "mcp" or "ui".');
  }

  const configuredPath = process.env[envName]; // line read variable selected by envName. eg - process.env.NARZISS_UI_ROOT or process.env.NARZISS_REPO_ROOT. 

  if (!configuredPath) {
    throw new Error(`${envName} is missing from your .env file.`);
  }

  const root = path.resolve(configuredPath); // turns the folder path into a full, absolute path.
// Val of configuredPath will be : C:/Users/Adya mishra/OneDrive/Desktop/new-folder/narziss-frontend/Narziss-frontend or "C:/Users/Adya mishra/Code/narziss-mcp-server" 
  
  const details = await fs.stat(root); // fs.stat(...) gives us information about the folder, such as whether it is a real folder and how big it is.

  if (!details.isDirectory()) { // This checks whether the path points to a folder.
    throw new Error(`${envName} must point to a folder.`);
  }

  return root;
}




// This file is a helper for reading files inside the project folder. It checks that the file is allowed and not too big, then reads it and returns its content.
// It lets our server read a text file while blocking paths outside the project and files such as .env
const blockedFolders = new Set([
  ".git",
  "node_modules",
  ".qa",
  "dist",
  "build",
]);

const allowedExtensions = new Set([
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".json",
  ".css",
  ".html",
  ".md",
  ".sql",
  ".yml",
  ".yaml",
  ".toml",
  ".txt",
]);

const maxFileSize = 512 * 1024;



// Purpose : This function checks whether a given file or folder is inside the project folder. It returns true if it is, false if it is outside.
// safe file reader: checks that the file is inside the project folder, not blocked, and not too big. Then reads it and returns its content.
function isInsideRoot(root, target) { // root is the main project folder, target is the file/folder we want to read. 
  const relative = path.relative(root, target); // path.relative(...) gives the path from root to target. If target is outside root, it will start with .. or be an absolute path.

  return (
    relative === "" ||
    (relative !== ".." &&
      !relative.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relative))
  );
} // function will return true if the target is inside the root folder, false if it is outside.




// Purpose: This function checks whether a given file or folder is blocked. It returns true if it is blocked, false if it is allowed.
function isBlockedPath(relativePath) {
  const parts = relativePath.split(path.sep).map((part) => part.toLowerCase()); // splits the path and changes to lowercase for case-insensitive comparison
  const filename = parts.at(-1) || ""; // gets the last part of the path, which is usually the filename.

  return ( 
    parts.some((part) => blockedFolders.has(part)) ||
    filename === ".env" ||
    filename.startsWith(".env.") ||
    filename.endsWith(".key") ||
    filename.endsWith(".pem") ||
    filename.includes("secret") ||
    filename.includes("credential")
  ); // It returns true if the path contains a blocked folder, or the filename looks sensitive, such as .env, .key, .pem, or a name containing secret or credential.
}



// Purpose: This function reads a file inside the project folder but do not understand whats happening, after checking that it is allowed and not too big. It returns the file's content.
export async function readProjectFile(relativePath, projectTarget = "mcp") {
  const root = await getRepositoryRoot(projectTarget); // Takes folder path from getRepositoryRoot() 
  const target = path.resolve(root, relativePath);  // path.resolve(...) combines "the project folder path" with the "relative path" to get the full path to the target file.

  if (!isInsideRoot(root, target)) {
    throw new Error("That path is outside the configured project.");
  }

  if (isBlockedPath(path.relative(root, target))) { // compares the relative path of the target file to the blocked folders and filenames. If it matches any of them, it throws an error.
    throw new Error("That file or folder is excluded from reading.");
  }

  const realTarget = await fs.realpath(target); // checks the real location of the target file/folder.

  if (!isInsideRoot(root, realTarget)) { // checks if realTarget is inside the project folder. If not, it throws an error.
    throw new Error("That file resolves outside the configured project.");
  }

  if (isBlockedPath(path.relative(root, realTarget))) { // Checks the file’s actual location against the blocked list. The real location might differ from the path that was originally requested.
    throw new Error("That file or folder is excluded from reading.");
  }

  const extension = path.extname(realTarget).toLowerCase(); // turn extension name to lowercase for case-insensitive comparison

  if (!allowedExtensions.has(extension)) {
    throw new Error("This file type is not allowed.");
  }

  const details = await fs.stat(realTarget); // check type and size of the file/folder. fs.stat(...) gives us information about the file/folder, such as whether it is a regular file and how big it is.

  if (!details.isFile() || details.size > maxFileSize) {
    throw new Error("The file is not a regular file or is larger than 512 KB.");
  }

  const content = await fs.readFile(realTarget, "utf8"); // Reads the file’s text and saves it in content. "utf8" tells JavaScript to read it as normal text.

  return {
    path: path.relative(root, realTarget),
    content,
  };
}


//-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
// following func will help us to get file/folder via searching by name.
// It returns up to 100 matching file paths. It does not open or read the files.

export async function findProjectFiles(searchText, projectTarget = "mcp") { // searchText is provided by user.
  const root = await getRepositoryRoot(projectTarget); // get the folder path from getRepositoryRoot() 
  const matches = []; // matching file paths will be stored in this array.
  const searchTerm = searchText.trim().toLowerCase(); // trim() removes extra whitespace from the beginning and end, and toLowerCase() makes it lowercase for case-insensitive comparison. 

  if (!searchTerm) {
    throw new Error("Enter a file name or part of a file name to search for.");
  }

  async function searchFolder(folderPath) { // folderpath is the root in which we stored getRepositoryRoot() 
    if (matches.length >= 100) { // matches.length tells us how many file paths are already in the list.
      return; // stops func when 100 matches are found.
    }

    const entries = await fs.readdir(folderPath, { withFileTypes: true }); // fs.readdir(...) reads the contents of the folder. withFileTypes: true means it will give us information about each item, such as whether it is a file or folder.

    for (const entry of entries) { // Folder ke andar har item ko ek-ek karke check karo.
      const fullPath = path.join(folderPath, entry.name); // - entry.name is the item’s name, such as App.jsx or components. - path.join(...) combines the folder path and item name safely.- The complete path is saved as fullPath.
      const relativePath = path.relative(root, fullPath); // This finds the path from the project’s main folder (root) to this item.

      if (isBlockedPath(relativePath)) { // - checks whether this path is on the project’s blocked list.
        continue; // skips this item and moves to the next item in the loop.
      }

      if (entry.isDirectory()) { // checks if current item is a folder. 
        await searchFolder(fullPath); // If it is a folder, the function searches inside it too.
      } 
      else if ( 
        entry.isFile() &&
        entry.name.toLowerCase().includes(searchTerm)
      ) 
      {
        matches.push(relativePath); // If the item is a file and its name contains the search term, it adds the relative path to the matches array.
      }

      if (matches.length >= 100) {
        return;
      }
    }
  }

  await searchFolder(root); // This starts the search at the project’s main folder.

  return matches;
}