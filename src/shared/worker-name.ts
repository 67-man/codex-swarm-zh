// A worker's canonical name is its routing key. No second nickname or
// per-view assignment. The English list is used only when no name is supplied.
const defaults = ["alice","ben","charlie","oliver","ivy","leo","anna","mia",
  "lily","liam","grace","finn","zoe","owen","claire","nora"] as const;

export function nextWorkerName(used: Set<string>): string {
  for (let cycle=1; ;cycle++) {
    for (const first of defaults) {
      const name=cycle===1 ? first : first+cycle;
      if (!used.has(name)) {used.add(name);return name;}
    }
  }
}

export function displayName(name:string):string {
  const base=name.replace(/\d+$/,"");
  return defaults.some(n=>n===base) ? name[0].toUpperCase()+name.slice(1) : name;
}
