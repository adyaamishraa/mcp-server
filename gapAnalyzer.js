function normalizePath(path) { // takes path and convert in standard format.
  return path
    .split(/[?#]/)[0]          /*? ya # ke baad ka part hata deta hai.*/
    .replace(/\/+$/, "")       // Last mein extra / hata deta hai.
    .replace(/\/:[^/]+/g, "/:param")  // Dynamic parameters ka naam standard kar deta hai.
    .replace(/\/\{[^/]+\}/g, "/:param") || "/"; // Curly brackets wale parameters bhi standard karta hai.
}



export function compareApiContracts( 
  uiRequests,                        // Frontend ko kaunsi APIs chahiye
  backendRoutes,                     // Backend mein kaunsi APIs available hain
  backendInventoryComplete = false,  //	Kya backend ki poori route list available hai
) {
  return uiRequests.map((request) => {              // Har frontend request ko ek-ek karke check karega.
    const matches = backendRoutes.filter((route) => // Ye backend routes mein matching route dhoondhega.
      route.method === request.method &&
      normalizePath(route.path) === normalizePath(request.path)
    );

    let status = "needs_review"; // Default status hai ki isko check karna padega.
    
    if (matches.length > 0) {                
      status = "possible_match";             // Agar matching route mil gaya, toh possible_match.
    } 
    else if (backendInventoryComplete) {
      status = "missing_from_inventory";     // Agar poori backend route list available hai aur match nahi mila, toh missing_from_inventory.
    }

    return {               // Ye har frontend request ka result return karega.
      uiRequest: request,
      status,
      matches,
    };
  });
}