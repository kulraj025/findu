// Local/test-only seed data. Never imported by the production migration path.
// Every example row is marked is_demo = 1 and every public response labels it Example.

async function seedDemo(db) {
  await db.run(`
    INSERT INTO users (email, name, role, sso_id) VALUES
      ('staff@deu.ac.kr', 'Desk Staff', 'staff', 'sso-staff'),
      ('admin@deu.ac.kr', 'Admin', 'admin', 'sso-admin'),
      ('minji@deu.ac.kr', 'Min-ji', 'student', 'sso-minji'),
      ('jun@deu.ac.kr', 'Jun', 'student', 'sso-jun'),
      ('min-ji@campus.edu', 'Min-ji', 'student', 'sso-minji-campus'),
      ('staff@campus.edu', 'Desk Staff', 'staff', 'sso-staff-campus')
    ON CONFLICT (email) DO NOTHING
  `);

  if (process.env.SEED_DEMO === 'false') return;

  const user = async (sso) => (await db.get('SELECT id FROM users WHERE sso_id = ?', sso)).id;
  const minji = await user('sso-minji');
  const jun = await user('sso-jun');
  const staff = await user('sso-staff');

  const stamp = (daysAgo, hour) => new Date(Date.now() - daysAgo * 86400000 + hour * 3600000)
    .toISOString().replace('T', ' ').slice(0, 19);

  const demoItems = [
    ['found', 'Wallet or card', 'Leather wallet', 'Library', 7, 'Returned', 22, 'What is the first card in the wallet?', 'library card'],
    ['lost', 'Keys', 'Keys with blue lanyard', 'Building 3', 4, 'Lost', null, null, null],
    ['found', 'Electronics', 'Phone charger', 'Student Center', 5, 'Returned', 18, 'Which brand logo is on the charger?', 'lenovo'],
    ['lost', 'Bag', 'Blue backpack', 'Gym', 3, 'Lost', null, null, null],
    ['found', 'Electronics', 'Wireless earbuds', 'Lecture halls', 2, 'Found', null, 'What colour is the case?', 'white'],
    ['lost', 'Clothing', 'Wool scarf', 'Library', 5, 'Lost', null, null, null],
    ['found', 'Wallet or card', 'Student ID card', 'Student Center', 2, 'Found', null, 'Which faculty is printed on the card?', 'engineering'],
    ['found', 'Other', 'Steel water bottle', 'Gym', 3, 'Found', null, 'What word is on the bottle?', 'deu'],
    ['lost', 'Other', 'Black umbrella', 'Building 3', 6, 'Lost', null, null, null],
    ['found', 'Clothing', 'Round glasses', 'Library', 4, 'Found', null, 'What colour is the case?', 'black'],
    ['lost', 'Other', 'Notebook', 'Lecture halls', 5, 'Claim Pending', null, null, null],
    ['found', 'Other', 'Lab goggles', 'Building 3', 7, 'Claimed', null, 'What is written on the strap?', 'lab 3'],
    ['found', 'Other', 'Grey umbrella', 'Student Center', 6, 'Returned', 20, 'What identifying detail was reported?', 'demo'],
    ['found', 'Other', 'Spiral notebook', 'Library', 7, 'Returned', 24, 'What identifying detail was reported?', 'demo'],
    ['found', 'Keys', 'Silver keyring', 'Gym', 8, 'Returned', 26, 'What identifying detail was reported?', 'demo'],
    ['found', 'Electronics', 'White charger', 'Building 3', 5, 'Returned', 16, 'What identifying detail was reported?', 'demo'],
    ['found', 'Clothing', 'Red scarf', 'Lecture halls', 9, 'Returned', 28, 'What identifying detail was reported?', 'demo'],
    ['found', 'Bag', 'Green backpack', 'Student Center', 4, 'Returned', 14, 'What identifying detail was reported?', 'demo'],
    ['found', 'Clothing', 'Reading glasses', 'Library', 3, 'Returned', 12, 'What identifying detail was reported?', 'demo'],
    ['found', 'Wallet or card', 'Student ID card (spare)', 'Gym', 6, 'Returned', 22, 'What identifying detail was reported?', 'demo'],
    ['found', 'Other', 'Blue water bottle', 'Building 3', 2, 'Returned', 12, 'What identifying detail was reported?', 'demo'],
    ['found', 'Other', 'Safety goggles', 'Lecture halls', 8, 'Returned', 25, 'What identifying detail was reported?', 'demo']
  ];

  for (const [type, category, title, location, daysAgo, status, hours, question, answer] of demoItems) {
    const exists = await db.get('SELECT 1 FROM items WHERE title = ? AND is_demo = 1', title);
    if (exists) continue;
    const createdAt = stamp(daysAgo, 9);
    const eventDate = createdAt.slice(0, 10);
    const reporter = type === 'lost' ? minji : jun;
    const matchHint = title === 'Keys with blue lanyard' ? 'Similar lost report in Building 3' : null;
    const info = await db.run(
      `INSERT INTO items
         (type, category, title, location, event_date, status, reporter_id, is_guest, is_demo,
          question, answer, match_hint, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?, ?, ?, ?)`,
      type, category, title, location, eventDate, status, reporter,
      question, answer, matchHint, createdAt, createdAt
    );
    const itemId = Number(info.lastInsertRowid);

    if (status === 'Claim Pending' || status === 'Claimed' || status === 'Returned') {
      const approved = status !== 'Claim Pending';
      const claimant = type === 'lost' ? jun : minji;
      const handedAt = hours ? stamp(daysAgo, 9 + hours) : createdAt;
      const claimInfo = await db.run(
        `INSERT INTO claims
           (item_id, claimant_id, claimant_name, claimant_email, answer, decision, decided_by, decided_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        itemId, claimant, 'Demo Claimant', 'demo@example.com', 'demo answer',
        approved ? 'approved' : 'pending', approved ? staff : null,
        approved ? handedAt : null, createdAt
      );
      if (status === 'Returned') {
        await db.run('INSERT INTO handovers (claim_id, staff_id, handed_at) VALUES (?, ?, ?)',
          Number(claimInfo.lastInsertRowid), staff, handedAt);
      }
    }
  }

  await db.run(
    "UPDATE items SET match_hint = ? WHERE title = 'Keys with blue lanyard' AND is_demo = 1",
    'Similar lost report in Building 3'
  );
}

module.exports = { seedDemo };
