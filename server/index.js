const express = require('express');
const app = express();
const session = require('express-session');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });   // bada/.env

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

const { attachUser } = require('./tools/auth');
const indexRouters = require('./api/index');
const insideApi = require('./api/inside');
const outsideApi = require('./api/outside');
const authRouters = require('./api/auth');
const clubRouters = require('./api/club');

const port = process.env.PORT || 3000;

console.log(port);

app.use(express.static(path.join(__dirname + '/static')));
app.use(express.json({ limit: '1mb' }));   // 팀 문서를 통째로 저장해서 넉넉하게
app.use(express.urlencoded({ extended: true }));
app.set('view engine', 'ejs');
app.set('views', __dirname + '/views');

app.use(attachUser);

app.use('/api/inside', insideApi);
app.use('/api/outside', outsideApi);
app.use('/auth', authRouters);
app.use('/club', clubRouters);
app.use('/', indexRouters);

app.listen(port, () => {
    console.log(`Server is running on port ${port}`);
});