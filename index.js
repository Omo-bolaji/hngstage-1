const express = require('express')
const { Pool } = require('pg')
const { v7: uuidv7 } = require('uuid')

const app = express()
app.use(express.json())

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*')
  next()
})

const pool = new Pool({
  connectionString: 'postgresql://neondb_owner:npg_gBZWMp17NlLS@ep-plain-recipe-an5sqhay-pooler.c-6.us-east-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require',
  ssl: { rejectUnauthorized: false }
})

async function initDB() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      name TEXT UNIQUE NOT NULL,
      gender TEXT,
      gender_probability FLOAT,
      sample_size INTEGER,
      age INTEGER,
      age_group TEXT,
      country_id TEXT,
      country_probability FLOAT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `)
}

function getAgeGroup(age) {
  if (age <= 12) return 'child'
  if (age <= 19) return 'teenager'
  if (age <= 59) return 'adult'
  return 'senior'
}

// POST /api/profiles
app.post('/api/profiles', async (req, res) => {
  const { name } = req.body

  if (!name || String(name).trim() === '') {
    return res.status(400).json({ status: 'error', message: 'Name is required' })
  }

  if (typeof name !== 'string') {
    return res.status(422).json({ status: 'error', message: 'Name must be a string' })
  }

  try {
    const existing = await pool.query('SELECT * FROM profiles WHERE name = $1', [name.toLowerCase()])
    if (existing.rows.length > 0) {
      return res.status(200).json({ status: 'success', message: 'Profile already exists', data: existing.rows[0] })
    }

    const [genderRes, agifyRes, nationalizeRes] = await Promise.all([
      fetch(`https://api.genderize.io?name=${name}`),
      fetch(`https://api.agify.io?name=${name}`),
      fetch(`https://api.nationalize.io?name=${name}`)
    ])

    const genderData = await genderRes.json()
    const agifyData = await agifyRes.json()
    const nationalizeData = await nationalizeRes.json()

    if (!genderData.gender || genderData.count === 0) {
      return res.status(502).json({ status: 'error', message: 'Genderize returned an invalid response' })
    }

    if (!agifyData.age) {
      return res.status(502).json({ status: 'error', message: 'Agify returned an invalid response' })
    }

    if (!nationalizeData.country || nationalizeData.country.length === 0) {
      return res.status(502).json({ status: 'error', message: 'Nationalize returned an invalid response' })
    }

    const topCountry = nationalizeData.country.reduce((a, b) => a.probability > b.probability ? a : b)

    const id = uuidv7()
    const age_group = getAgeGroup(agifyData.age)

    const result = await pool.query(
      `INSERT INTO profiles (id, name, gender, gender_probability, sample_size, age, age_group, country_id, country_probability)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [id, name.toLowerCase(), genderData.gender, genderData.probability, genderData.count, agifyData.age, age_group, topCountry.country_id, topCountry.probability]
    )

    return res.status(201).json({ status: 'success', data: result.rows[0] })

  } catch (error) {
    return res.status(500).json({ status: 'error', message: 'Internal server error' })
  }
})

// GET /api/profiles
app.get('/api/profiles', async (req, res) => {
  try {
    let query = 'SELECT * FROM profiles WHERE 1=1'
    const params = []

    if (req.query.gender) {
      params.push(req.query.gender.toLowerCase())
      query += ` AND LOWER(gender) = $${params.length}`
    }

    if (req.query.country_id) {
      params.push(req.query.country_id.toUpperCase())
      query += ` AND UPPER(country_id) = $${params.length}`
    }

    if (req.query.age_group) {
      params.push(req.query.age_group.toLowerCase())
      query += ` AND LOWER(age_group) = $${params.length}`
    }

    const result = await pool.query(query, params)
    return res.status(200).json({ status: 'success', count: result.rows.length, data: result.rows })

  } catch (error) {
    return res.status(500).json({ status: 'error', message: 'Internal server error' })
  }
})

// GET /api/profiles/:id
app.get('/api/profiles/:id', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM profiles WHERE id = $1', [req.params.id])
    if (result.rows.length === 0) {
      return res.status(404).json({ status: 'error', message: 'Profile not found' })
    }
    return res.status(200).json({ status: 'success', data: result.rows[0] })
  } catch (error) {
    return res.status(500).json({ status: 'error', message: 'Internal server error' })
  }
})

// DELETE /api/profiles/:id
app.delete('/api/profiles/:id', async (req, res) => {
  try {
    const result = await pool.query('DELETE FROM profiles WHERE id = $1 RETURNING *', [req.params.id])
    if (result.rows.length === 0) {
      return res.status(404).json({ status: 'error', message: 'Profile not found' })
    }
    return res.status(204).send()
  } catch (error) {
    return res.status(500).json({ status: 'error', message: 'Internal server error' })
  }
})

const PORT = process.env.PORT || 3000
initDB().then(() => {
  app.listen(PORT, () => console.log(`Server running on port ${PORT}`))
})