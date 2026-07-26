const bcrypt = require('bcryptjs');

const password = process.argv[2];

if (!password) {
  console.log('Please provide a password as an argument. Example: node hash-password.js mysecretpassword');
  process.exit(1);
}

const salt = bcrypt.genSaltSync(10);
const hash = bcrypt.hashSync(password, salt);

console.log('\n--- Generated Hash ---');
console.log(hash);
console.log('----------------------\n');
console.log('Copy the hash above and paste it into your .env file as ADMIN_PASSWORD_HASH=...\n');
