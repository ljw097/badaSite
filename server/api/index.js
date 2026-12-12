const express = require('express');
const router = express.Router();

router.get('/', (req, res) => {
    if(req.session.user) {
        res.render('index_loggedin', { user: req.session.user });
    } else {
        res.render('index'); 
    }    
})

module.exports = router;

