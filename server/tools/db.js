const mysql = require('mysql2/promise');

const pool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || 'password',
    database: process.env.DB_NAME || 'mydatabase',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    dateStrings: true,      // DATE/DATETIME 을 'YYYY-MM-DD HH:MM:SS' 문자열로 (시간대 변환 없이)
});

// 모든 연결을 한국 시간으로 (NOW(), CURDATE(), DEFAULT CURRENT_TIMESTAMP)
pool.pool.on('connection', conn => conn.query("SET time_zone = '+09:00'"));

module.exports = pool;
