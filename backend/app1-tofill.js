// 1. 使用Express开发一个HTTP服务器，实现5个API：获取todo列表、获取单个todo详情、新增单个todo、删除单个todo、更新单个todo
// 2. 所有接口使用MySQL或者MongoDB实现数据持久化（使用node-mysql或node-mongo连接数据库）
// 3. API测试工具（Postman/Bruno/APIfox）中添加上述5个API的测试，并添加到一个Collection中

const express = require('express')
const mysql = require('mysql2')
const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const svgCaptcha = require('svg-captcha');
const session = require('cookie-session');
const { v4: uuidv4 } = require('uuid');
const captchaStore = new Map();

const connection = mysql.createConnection({
  host: '127.0.0.1',
  port: 3306,
  user: 'root',
  password: '235855',
  database: 'todo'
})

connection.connect(err => {
  if (err) {
    console.error('failed to connect to database, error: ', err)
    process.exit(1)
  }
})

const app = express()
app.use(express.json())

// 在 app.use(express.json()) 之后添加
app.use((req, res, next) => {
  // 必须添加这一行，否则前端浏览器出于安全考虑拿不到自定义 Header
  res.header("Access-Control-Expose-Headers", "X-Captcha-Key");
  next();
});

app.use(session({
  name: 'session',
  keys: ['captcha-secret-key'],
  maxAge: 2 * 60 * 1000 // 验证码2分钟有效
}));

const path = require('path')
app.use(express.static(path.join(__dirname, '../frontend')))

const JWT_SECRET = 'your-secret-key' // 生产环境中应该使用环境变量

// JWT认证中间件
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization']
  const token = authHeader && authHeader.split(' ')[1]

  if (!token) {
    return res.status(401).json({ msg: '访问被拒绝，请先登录' })
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ msg: '令牌无效' })
    }
    req.user = user
    next()
  })
}

app.get('/captcha', (req, res) => {
  const captcha = svgCaptcha.create({
    size: 4,
    noise: 2,
    color: true,
    background: '#f0f0f0',
    charPreset: '0123456789'
  });
  
  const captchaKey = uuidv4(); // 为这次验证码生成一个“身份证”
  
  // 存入 Map，设置 2 分钟过期
  captchaStore.set(captchaKey, {
    text: captcha.text.toLowerCase(),
    expires: Date.now() + 2 * 60 * 1000
  });

  // 响应头返回 key，图片返回 svg
  res.type('svg');
  res.set('X-Captcha-Key', captchaKey); // 前端需要从响应头获取这个 key
  res.status(200).send(captcha.data);
});

// 用户注册
app.post('/register', async (req, res) => {
  const { username, password, captcha, captchaKey } = req.body;

  // 从 Map 中获取对应的验证码
  const record = captchaStore.get(captchaKey);
  if (!record || Date.now() > record.expires) {
    return res.status(400).json({ msg: '验证码失效，请重新获取' });
  }
  if (captcha.toLowerCase() !== record.text) {
    return res.status(400).json({ msg: '验证码错误' });
  }
  
  // 验证通过后立即销毁，防止暴力破解
  captchaStore.delete(captchaKey);

  if (!username || !password) return res.status(400).json({ msg: '用户名和密码不能为空' })

  try {
    const checkUserSql = 'SELECT * FROM users WHERE username = ?'
    connection.query(checkUserSql, [username], async (err, results) => {
      if (err) return res.status(500).json({ msg: '数据库错误' })
      if (results.length > 0) return res.status(400).json({ msg: '用户名已存在' })

      const hashedPassword = await bcrypt.hash(password, 10)
      const insertUserSql = 'INSERT INTO users (username, password) VALUES (?, ?)'
      connection.query(insertUserSql, [username, hashedPassword], (err, result) => {
        if (err) return res.status(500).json({ msg: '创建用户失败' })
        res.status(201).json({ msg: '注册成功' })
      })
    })
  } catch (error) {
    res.status(500).json({ msg: '服务器错误' })
  }
})

// 用户登录
app.post('/login', (req, res) => {
  const { username, password, captcha, captchaKey } = req.body;

  const record = captchaStore.get(captchaKey);
  if (!record || Date.now() > record.expires) {
    return res.status(400).json({ msg: '验证码失效' });
  }
  if (captcha.toLowerCase() !== record.text) {
    return res.status(400).json({ msg: '验证码错误' });
  }

  captchaStore.delete(captchaKey);

  const sql = 'SELECT * FROM users WHERE username = ?'
  connection.query(sql, [username], async (err, results) => {
    if (err) return res.status(500).json({ msg: '数据库错误' })
    if (results.length === 0) return res.status(400).json({ msg: '用户名或密码错误' })

    const user = results[0]
    try {
      const isValidPassword = await bcrypt.compare(password, user.password)
      if (!isValidPassword) return res.status(400).json({ msg: '用户名或密码错误' })

      const token = jwt.sign(
        { userId: user.id, username: user.username },
        JWT_SECRET,
        { expiresIn: '24h' }
      )
      res.json({ msg: '登录成功', token, user: { id: user.id, username: user.username } })
    } catch (error) {
      res.status(500).json({ msg: '服务器错误' })
    }
  })
})

// 获取当前用户信息
// 修改/me接口，添加更详细的错误处理
app.get('/me', authenticateToken, (req, res) => {
  console.log('User from token:', req.user); // 添加日志
  
  if (!req.user || !req.user.userId) {
    return res.status(401).json({ msg: '无效的用户令牌' });
  }

  const sql = 'SELECT id, username FROM users WHERE id = ?'
  connection.query(sql, [req.user.userId], (err, results) => {
    if (err) {
      console.error('Database error in /me:', err);
      return res.status(500).json({ msg: '数据库查询错误' });
    }

    if (results.length === 0) {
      return res.status(404).json({ msg: '用户不存在' });
    }

    res.json({ user: results[0] });
  });
});

// 修改所有todo相关的API，添加认证和用户隔离
// 获取todo列表（带分页和搜索过滤）
app.get('/todos', authenticateToken, function (req, res) {
  // 1. 获取并格式化分页参数，确保它们是数字类型
  const page = parseInt(req.query.page) || 1;
  const size = parseInt(req.query.size) || 10;
  const content = req.query.content || ''; // 搜索内容
  const status = req.query.status;         // 状态过滤 (0或1)

  // 2. 基础 SQL 语句，锁定当前登录用户的数据 (usersid)
  let sql = 'SELECT * FROM todos WHERE usersid = ?';
  let params = [req.user.userId];

  // 3. 动态拼接搜索条件
  if (content) {
    sql += ' AND content LIKE ?';
    params.push(`%${content}%`);
  }

  if (status !== undefined && status !== '') {
    sql += ' AND status = ?';
    params.push(parseInt(status));
  }

  // 4. 添加排序：按截止日期升序，且新创建的在前面
  sql += ' ORDER BY deadline ASC, id DESC';

  // 5. 添加分页逻辑 (LIMIT ?, ?)
  // 关键修正：MySQL 的 LIMIT 必须是数字，这里强制转换
  sql += ' LIMIT ?, ?';
  const offset = (page - 1) * size;
  params.push(Number(offset));
  params.push(Number(size));

  // 6. 执行查询
  connection.query(sql, params, (err, result) => {
    if (err) {
      console.error('查询列表报错:', err);
      return res.status(500).json({ msg: '数据库查询失败', error: err.message });
    }

    // 7. 查询该条件下的总条数，以便前端计算分页
    let countSql = 'SELECT COUNT(*) as total FROM todos WHERE usersid = ?';
    let countParams = [req.user.userId];
    
    if (content) {
      countSql += ' AND content LIKE ?';
      countParams.push(`%${content}%`);
    }
    if (status !== undefined && status !== '') {
      countSql += ' AND status = ?';
      countParams.push(parseInt(status));
    }

    connection.query(countSql, countParams, (countErr, countResult) => {
      if (countErr) {
        return res.status(500).json({ msg: '获取总数失败' });
      }

      // 返回数据给前端
      res.status(200).json({
        data: result,
        total: countResult[0].total,
        page: page,
        size: size
      });
    });
  });
});

app.get('/todos/:id', authenticateToken, function (req, res) {
  const { id } = req.params
  if (isNaN(id)) {
    return res.status(400).json({msg: "invalid parameters"})
  }
  const sql = 'SELECT * FROM todos WHERE id = ? AND usersid = ?'
  connection.query(sql, [id, req.user.userId], (err, result) => {
    if (err) {
      return res.status(500).json({msg: err})
    }

    if (result.length <= 0) {
      return res.status(404).end()
    } else {
      res.json(result[0])
    }
  })
})

app.post('/todos', authenticateToken, function (req, res) {
  const { content, deadline } = req.body
  if (!content) {
    return res.status(400).json({ msg: "invalid parameters" })
  }
  const sql = 'INSERT INTO todos (content, deadline, usersid) VALUES (?, ?, ?)'
  connection.query(sql, [content, deadline, req.user.userId], (err, result) => {
    if (err) {
      return res.status(500).json({ msg: err })
    }
    res.status(200).json({ id: result.insertId })
  })
})

app.put('/todos/:id', authenticateToken, function (req, res) {
  const { id } = req.params
  const { content, deadline, status } = req.body
  
  const sql = 'UPDATE todos SET content = ?, deadline = ?, status = ? WHERE id = ? AND usersid = ?'
  const formattedDeadline = deadline ? deadline : null
  
  const args = [content, formattedDeadline, status, id, req.user.userId]

  connection.query(sql, args, (err, result) => {
    if (err) {
      console.error('Update error:', err);
      return res.status(500).json({msg: err})
    }

    if (result.affectedRows === 0) {
      return res.status(404).end()
    }

    res.status(200).end()
  })
})

app.delete('/todos/:id', authenticateToken, function (req, res) {
  const { id } = req.params
  if (!id) {
    return res.status(400).json({msg: "invalid parameters"})
  }
  const sql = 'DELETE FROM todos WHERE id = ? AND usersid = ?'
  
  connection.query(sql, [id, req.user.userId], (err, result) => {
    if (err) {
      return res.status(500).json({msg: err.message || "删除失败"})
    }
    
    if (result.affectedRows === 0) {
      return res.status(404).json({msg: "Todo not found"})
    }
    
    res.status(200).json({msg: "Todo deleted successfully"})
  })
})

const server = app.listen(3000, 'localhost', function () {
  const host = server.address().address
  const port = server.address().port
  console.log("Running server at http://%s:%s", host, port)
})