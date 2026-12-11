const express = require('express');
const router = express.Router();

router.get('login', (req, res) => {
    console.log('test');
})

module.exports = router;