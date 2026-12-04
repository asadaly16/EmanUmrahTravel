// Run the site on your own computer: npm start
const app = require('./lib/app');
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Eman Umrah Travel running → http://localhost:${PORT}  (admin: /admin)`));
