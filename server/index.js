const express = require('express');
const app = express();
const session = require('express-session');
const env = require('dotenv').config({ path: '../.env'});
const path = require('path');

app.use(
  session({
    secret: process.env.SESSION_SECRET || 'default_secret',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      maxAge: 1000 * 60 * 60, // 1 hour
    },
  })
);

const indexRouters = require('./api/index');
const authRouters = require('./api/auth');
const clubRouters = require('./api/club');

const port = process.env.PORT || 3000;

console.log(port);

app.use(express.static(path.join(__dirname + '/static')));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.set('view engine', 'ejs');
app.set('views', __dirname + '/views');


app.use('/', indexRouters);
app.use('/auth', authRouters);
app.use('/club', clubRouters);


app.listen(port, () => {
    console.log(`Server is running on port ${port}`);
});