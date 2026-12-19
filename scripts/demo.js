// Creates (or resets) the demo accounts on this computer's database. Admins can do the same on the
// live site from Accounts → Demo accounts.  Usage: npm run demo -- <password>
import { setupDemo, DEMO_USERS } from '../src/demo.js';

const password = process.argv[2];
if (!password) { console.error('Usage: npm run demo -- <password (8+ characters)>'); process.exit(1); }
setupDemo(password);
console.log(`Demo accounts ready (password: the one you gave):\n${DEMO_USERS.map((u) => `  ${u.username.padEnd(13)} ${u.about}`).join('\n')}`);
