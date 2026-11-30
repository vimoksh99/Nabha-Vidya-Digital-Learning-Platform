const bcrypt = require('bcryptjs');

function seedDatabase(db, { reset = false } = {}) {
  if (reset) {
    db.exec(`
      DELETE FROM audit_logs;
      DELETE FROM user_badges;
      DELETE FROM badges;
      DELETE FROM assessment_submissions;
      DELETE FROM assessment_questions;
      DELETE FROM assessments;
      DELETE FROM activity_attempts;
      DELETE FROM activities;
      DELETE FROM lesson_progress;
      DELETE FROM lessons;
      DELETE FROM courses;
      DELETE FROM users;
      DELETE FROM schools;
    `);
  }

  db.exec('BEGIN TRANSACTION;');
  try {
    // 1. Nabha Block Rural Schools
    const insertSchool = db.prepare(`
      INSERT INTO schools (name, name_pa, village, block, district, udise_code, connectivity_tier, student_count)
      VALUES (?, ?, ?, 'Nabha', 'Patiala', ?, ?, ?)
    `);

    const schoolsData = [
      ['Govt. High School Rohti Chhanna', 'ਸਰਕਾਰੀ ਹਾਈ ਸਕੂਲ ਰੋਹਟੀ ਛੰਨਾ', 'Rohti Chhanna', '03170408901', '3G-Moderate', 184],
      ['Govt. Sr. Sec. School Bhadson', 'ਸਰਕਾਰੀ ਸੀਨੀਅਰ ਸੈਕੰਡਰੀ ਸਕੂਲ ਭਾਦਸੋਂ', 'Bhadson', '03170401204', '4G-Fair', 312],
      ['Govt. Middle School Alohran', 'ਸਰਕਾਰੀ ਮਿਡਲ ਸਕੂਲ ਅਲੋਹਰਾਂ', 'Alohran', '03170400402', '2G-Low', 126],
      ['Govt. High School Kakrala', 'ਸਰਕਾਰੀ ਹਾਈ ਸਕੂਲ ਕਕਰਾਲਾ', 'Kakrala', '03170404501', '3G-Moderate', 165],
      ['Govt. Middle School Galwatti', 'ਸਰਕਾਰੀ ਮਿਡਲ ਸਕੂਲ ਗਲਵੱਟੀ', 'Galwatti', '03170403103', '2G-Low', 110]
    ];

    const schoolIds = schoolsData.map((s) => Number(insertSchool.run(...s).lastInsertRowid));

    // 2. Users (Students, Teacher, Admin)
    const studentHash = bcrypt.hashSync('Nabha@2026', 10);
    const teacherHash = bcrypt.hashSync('Teacher@2026', 10);
    const adminHash = bcrypt.hashSync('Admin@2026', 10);

    const insertUser = db.prepare(`
      INSERT INTO users (full_name, email, password_hash, role, grade, school_id, preferred_lang, xp, streak_days, avatar_initials)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const simranId = Number(insertUser.run('Simranpreet Kaur', 'simran@nabhavidya.in', studentHash, 'student', 8, schoolIds[0], 'en', 420, 9, 'SK').lastInsertRowid);
    const harpreetId = Number(insertUser.run('Harpreet Singh', 'harpreet@nabhavidya.in', studentHash, 'student', 9, schoolIds[1], 'pa', 290, 5, 'HS').lastInsertRowid);
    const manpreetId = Number(insertUser.run('Manpreet Kaur', 'manpreet@nabhavidya.in', studentHash, 'student', 8, schoolIds[2], 'pa', 195, 4, 'MK').lastInsertRowid);
    const teacherId = Number(insertUser.run('Gurpreet Singh Gill', 'gurpreet.teacher@nabhavidya.in', teacherHash, 'teacher', null, schoolIds[0], 'en', 880, 14, 'GG').lastInsertRowid);
    const adminId = Number(insertUser.run('Dr. Navjot Sharma', 'coordinator@nabhavidya.in', adminHash, 'admin', null, schoolIds[1], 'en', 1200, 21, 'NS').lastInsertRowid);

    // 3. Courses tailored to Rural Students in Nabha
    const insertCourse = db.prepare(`
      INSERT INTO courses (slug, title, title_pa, title_hi, subject, grade, medium, difficulty, estimated_minutes, description, description_pa, cover_theme, created_by, is_offline_ready)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);

    const c1 = Number(insertCourse.run(
      'digital-literacy-nabha',
      'Digital Literacy & Safe Internet',
      'ਡਿਜੀਟਲ ਸਾਖਰਤਾ ਅਤੇ ਸੁਰੱਖਿਅਤ ਇੰਟਰਨੈੱਟ',
      'डिजिटल साक्षरता और सुरक्षित इंटरनेट',
      'Computer Science',
      8,
      'Bilingual (EN/PA)',
      'Foundation',
      45,
      'Master smartphones, computer hardware, digital payments (UPI safety), e-governance portals, and cyber hygiene for everyday village life.',
      'ਰੋਜ਼ਾਨਾ ਪਿੰਡ ਦੇ ਜੀਵਨ ਲਈ ਸਮਾਰਟਫੋਨ, ਕੰਪਿਊਟਰ, UPI ਸੁਰੱਖਿਆ ਅਤੇ ਈ-ਗਵਰਨੈਂਸ ਪੋਰਟਲਾਂ ਦੀ ਸੁਰੱਖਿਅਤ ਵਰਤੋਂ ਸਿੱਖੋ।',
      'emerald',
      teacherId
    ).lastInsertRowid);

    const c2 = Number(insertCourse.run(
      'agri-mathematics-mensuration',
      'Practical Mathematics & Land Mensuration',
      'ਵਿਹਾਰਕ ਗਣਿਤ ਅਤੇ ਖੇਤੀਬਾੜੀ ਮਿਣਤੀ',
      'व्यावहारिक गणित और भूमि मापन',
      'Mathematics',
      8,
      'Bilingual (EN/PA)',
      'Intermediate',
      55,
      'Learn percentages, profit & loss in grain mandis, unit conversions (acres, bighas, hectares), and geometry through real farm calculations.',
      'ਅਨਾਜ ਮੰਡੀ ਵਿੱਚ ਲਾਭ-ਹਾਣੀ, ਪ੍ਰਤੀਸ਼ਤ, ਅਤੇ ਏਕੜ/ਬਿੱਘਾ/ਹੈਕਟੇਅਰ ਦੀ ਮਿਣਤੀ ਰਾਹੀਂ ਗਣਿਤ ਨੂੰ ਆਸਾਨੀ ਨਾਲ ਸਮਝੋ।',
      'saffron',
      teacherId
    ).lastInsertRowid);

    const c3 = Number(insertCourse.run(
      'sustainable-science-punjab',
      'Everyday Science & Groundwater Stewardship',
      'ਰੋਜ਼ਾਨਾ ਵਿਗਿਆਨ ਅਤੇ ਪਾਣੀ ਦੀ ਸੰਭਾਲ',
      'दैनिक विज्ञान और भूजल संरक्षण',
      'Science',
      8,
      'Bilingual (EN/PA)',
      'Intermediate',
      50,
      'Explore soil pH testing, crop rotation, solar micro-irrigation, and conserving Punjab’s precious groundwater table.',
      'ਮਿੱਟੀ ਦੀ pH ਜਾਂਚ, ਫ਼ਸਲੀ ਚੱਕਰ, ਸੋਲਰ ਸਿੰਚਾਈ ਅਤੇ ਪੰਜਾਬ ਦੇ ਧਰਤੀ ਹੇਠਲੇ ਪਾਣੀ ਦੀ ਸੰਭਾਲ ਬਾਰੇ ਵਿਗਿਆਨਕ ਸਮਝ।',
      'indigo',
      teacherId
    ).lastInsertRowid);

    const c4 = Number(insertCourse.run(
      'english-communication-youth',
      'Confident English for Rural Scholars',
      'ਪੇਂਡੂ ਵਿਦਿਆਰਥੀਆਂ ਲਈ ਆਤਮ-ਵਿਸ਼ਵਾਸੀ ਅੰਗਰੇਜ਼ੀ',
      'ग्रामीण छात्रों के लिए आत्मविश्वासी अंग्रेज़ी',
      'English',
      7,
      'Trilingual (EN/PA/HI)',
      'Foundation',
      40,
      'Build real-world spoken English, formal school applications, vocabulary bridges from Punjabi, and comprehension confidence.',
      'ਪੰਜਾਬੀ ਤੋਂ ਅੰਗਰੇਜ਼ੀ ਸ਼ਬਦ-ਕੋਸ਼, ਸਕੂਲ ਅਰਜ਼ੀਆਂ ਅਤੇ ਰੋਜ਼ਾਨਾ ਗੱਲਬਾਤ ਵਿੱਚ ਆਤਮ-ਵਿਸ਼ਵਾਸ ਪੈਦਾ ਕਰੋ।',
      'terracotta',
      teacherId
    ).lastInsertRowid);

    const c5 = Number(insertCourse.run(
      'logical-thinking-coding',
      'Foundational Coding & Problem Solving',
      'ਮੁੱਢਲੀ ਕੋਡਿੰਗ ਅਤੇ ਤਰਕਸ਼ੀਲ ਸੋਚ',
      'बुनियादी कोडिंग और समस्या समाधान',
      'Coding & Logic',
      9,
      'Bilingual (EN/PA)',
      'Challenge',
      60,
      'Understand algorithms, variables, loops, and step-by-step problem solving using visual logic and everyday village scenarios.',
      'ਐਲਗੋਰਿਦਮ, ਵੇਰੀਏਬਲ ਅਤੇ ਲੂਪਸ ਨੂੰ ਰੋਜ਼ਾਨਾ ਦੀਆਂ ਉਦਾਹਰਣਾਂ ਨਾਲ ਸਿੱਖ ਕੇ ਕੋਡਿੰਗ ਦੀ ਨੀਂਹ ਰੱਖੋ।',
      'royal',
      teacherId
    ).lastInsertRowid);

    // 4. Lessons
    const insertLesson = db.prepare(`
      INSERT INTO lessons (course_id, order_index, title, title_pa, duration_minutes, content_markdown, content_pa, key_takeaways_json, rural_context_example, xp_reward)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const lessonsData = [
      // Course 1: Digital Literacy
      [
        c1, 1,
        'Understanding Hardware, Cloud & Offline Apps',
        'ਹਾਰਡਵੇਅਰ, ਕਲਾਊਡ ਅਤੇ ਆਫ਼ਲਾਈਨ ਐਪਸ ਦੀ ਸਮਝ',
        12,
        '### How Digital Devices Work\nEvery smartphone or school computer combines **Hardware** (CPU, RAM, Storage, Screen) with **Software** (Operating System and Apps).\n\nWhen mobile internet is slow in villages, **Offline-First Apps** store lessons inside local device storage (`Cache / IndexedDB`) and sync your progress whenever 3G/4G returns.\n\n- **RAM** holds currently open apps temporarily.\n- **Storage (ROM)** keeps your downloaded books and videos even when switched off.\n- **Cloud Sync** safely backs up your certificates to the school server.',
        'ਹਰ ਸਮਾਰਟਫੋਨ ਜਾਂ ਸਕੂਲ ਕੰਪਿਊਟਰ ਵਿੱਚ ਹਾਰਡਵੇਅਰ (CPU, RAM, ਸਟੋਰੇਜ) ਅਤੇ ਸਾਫਟਵੇਅਰ ਮਿਲ ਕੇ ਕੰਮ ਕਰਦੇ ਹਨ। ਜਦੋਂ ਪਿੰਡ ਵਿੱਚ ਨੈੱਟਵਰਕ ਹੌਲੀ ਹੁੰਦਾ ਹੈ, ਤਾਂ ਆਫ਼ਲਾਈਨ ਐਪਸ ਪਾਠਾਂ ਨੂੰ ਫ਼ੋਨ ਵਿੱਚ ਸੰਭਾਲ ਲੈਂਦੀਆਂ ਹਨ।',
        JSON.stringify([
          'RAM is temporary active memory; Storage retains files offline.',
          'Offline-first apps cache lessons locally and sync scores later.',
          'Never install APK files from unknown WhatsApp forwards.'
        ]),
        'At Govt. High School Rohti Chhanna, students download the weekly Science bundle over school Wi-Fi and study at home without mobile data.',
        50
      ],
      [
        c1, 2,
        'UPI & Digital Banking Safety Essentials',
        'UPI ਅਤੇ ਡਿਜੀਟਲ ਬੈਂਕਿੰਗ ਸੁਰੱਖਿਆ ਦੇ ਨਿਯਮ',
        15,
        '### Protecting Your Family’s Hard-Earned Money\nDigital payments via **UPI** (BHIM, Google Pay, PhonePe) make paying electricity bills or buying seeds instant—but safety comes first.\n\n1. **PIN is ONLY for Sending Money**: You NEVER enter your UPI PIN to *receive* money.\n2. **Verify Caller Claims**: Scammers pretend to be bank officers or army buyers and send fake "Collect Request" links.\n3. **OTP is Secret**: Never share a 6-digit OTP over a phone call.',
        'UPI ਰਾਹੀਂ ਪੈਸੇ ਭੇਜਣ ਲਈ ਹੀ PIN ਦਰਜ ਕੀਤਾ ਜਾਂਦਾ ਹੈ—ਪੈਸੇ ਪ੍ਰਾਪਤ ਕਰਨ ਲਈ ਕਦੇ ਵੀ PIN ਜਾਂ OTP ਨਹੀਂ ਦੱਸਣਾ ਚਾਹੀਦਾ।',
        JSON.stringify([
          'Entering a UPI PIN always debits (sends) money, never credits it.',
          'Keep separate strong passwords for email and banking apps.',
          'Report cyber fraud immediately on national helpline 1930.'
        ]),
        'If a tractor spare-parts buyer sends a QR code claiming "scan this to receive Rs. 2,000", stop immediately—scanning & entering PIN sends money out.',
        60
      ],
      [
        c1, 3,
        'Accessing Punjab e-Seva & Scholarship Portals',
        'ਪੰਜਾਬ ਈ-ਸੇਵਾ ਅਤੇ ਵਜ਼ੀਫ਼ਾ ਪੋਰਟਲ ਦੀ ਵਰਤੋਂ',
        14,
        '### Navigating Citizen Portals Confidently\nStudents in Nabha can apply for **Post-Matric Scholarships**, download **DigiLocker** mark sheets, and verify birth/residence certificates online.\n\nAlways look for **`.gov.in`** or **`.nic.in`** at the end of a website address and check for the **HTTPS padlock** icon before uploading Aadhaar or school documents.',
        'ਸਰਕਾਰੀ ਵਜ਼ੀਫ਼ੇ ਅਤੇ ਡਿਜੀਲੌਕਰ ਸਰਟੀਫਿਕੇਟਾਂ ਲਈ ਹਮੇਸ਼ਾ .gov.in ਜਾਂ .nic.in ਵੈੱਬਸਾਈਟਾਂ ਦੀ ਹੀ ਵਰਤੋਂ ਕਰੋ।',
        JSON.stringify([
          'Verify official .gov.in domains before entering student details.',
          'DigiLocker documents are legally equivalent to physical certificates.',
          'Keep PDF scans under 200 KB for fast upload on 3G connections.'
        ]),
        'Simran downloaded her Class 7 PSEB marksheet via DigiLocker at the Nabha Sewa Kendra in under 2 minutes.',
        50
      ],

      // Course 2: Agricultural Mathematics
      [
        c2, 1,
        'Mandi Profit, Loss & Moisture Deductions',
        'ਅਨਾਜ ਮੰਡੀ ਵਿੱਚ ਲਾਭ, ਹਾਣੀ ਅਤੇ ਕਟੌਤੀ ਦਾ ਹਿਸਾਬ',
        16,
        '### Real Percentages at the Grain Market\nSuppose a farmer harvests **40 quintals** of wheat and sells at **Rs. 2,275 per quintal**. Gross revenue = `40 × 2,275 = Rs. 91,000`.\n\nIf input costs (seeds, diesel, fertilizer) were **Rs. 52,000**, then:\n- **Net Profit** = `91,000 - 52,000 = Rs. 39,000`\n- **Profit %** = `(39,000 / 52,000) × 100 = 75%`',
        'ਜੇਕਰ 40 ਕੁਇੰਟਲ ਕਣਕ 2,275 ਰੁਪਏ ਪ੍ਰਤੀ ਕੁਇੰਟਲ ਦੇ ਹਿਸਾਬ ਨਾਲ ਵਿਕੇ, ਤਾਂ ਕੁੱਲ ਰਕਮ 91,000 ਰੁਪਏ ਬਣਦੀ ਹੈ। ਖ਼ਰਚ ਘਟਾ ਕੇ ਸ਼ੁੱਧ ਲਾਭ ਅਤੇ ਪ੍ਰਤੀਸ਼ਤ ਕੱਢਣਾ ਸਿੱਖੋ।',
        JSON.stringify([
          'Profit % is always calculated on Cost Price (total input expense).',
          'Percentage = (Part / Whole) × 100.',
          'Checking weight slips prevents 1–2% billing errors.'
        ]),
        'Students verify their family’s wheat J-Form receipts from Nabha New Grain Market using percentage formulas.',
        60
      ],
      [
        c2, 2,
        'Area & Land Mensuration: Acres, Bighas & Hectares',
        'ਜ਼ਮੀਨ ਦੀ ਮਿਣਤੀ: ਏਕੜ, ਬਿੱਘਾ ਅਤੇ ਹੈਕਟੇਅਰ',
        18,
        '### Converting Traditional Punjab Units to Metric\nUnderstanding land area helps calculate exact seed and fertilizer quantities without waste.\n\n- **1 Acre (Killa)** = `4,046.86 m²` (approx. `4,840 sq yards`)\n- **1 Hectare** = `2.471 Acres` = `10,000 m²`\n- In Patiala/Nabha region, **1 Kaccha Bigha** ≈ `1,008 sq yards` (4.8 Bighas ≈ 1 Acre).\n\nIf a field is `110 m × 40 m`, Area = `4,400 m²` = `0.44 Hectares` ≈ `1.087 Acres`.',
        'ਪਟਿਆਲਾ-ਨਾਭਾ ਇਲਾਕੇ ਵਿੱਚ ਖੇਤ ਦੇ ਖੇਤਰਫਲ ਨੂੰ ਵਰਗ ਮੀਟਰ, ਏਕੜ ਅਤੇ ਹੈਕਟੇਅਰ ਵਿੱਚ ਬਦਲਣ ਨਾਲ ਬੀਜ ਅਤੇ ਖਾਦ ਦੀ ਸਹੀ ਮਾਤਰਾ ਪਤਾ ਲੱਗਦੀ ਹੈ।',
        JSON.stringify([
          'Area of rectangle = Length × Width.',
          '1 Hectare equals 10,000 square meters (~2.47 acres).',
          'Accurate area prevents over-application of urea.'
        ]),
        'Measuring the rectangular school playground in Kakrala (80m × 50m = 4,000 m² ≈ 1 Acre).',
        60
      ],
      [
        c2, 3,
        'Simple & Compound Interest for Cooperative Loans',
        'ਸਹਿਕਾਰੀ ਕਰਜ਼ਿਆਂ ਲਈ ਸਧਾਰਨ ਅਤੇ ਮਿਸ਼ਰਤ ਵਿਆਜ',
        15,
        '### Comparing Kisan Credit Card Rates\nSimple Interest formula: `SI = (P × R × T) / 100`.\nIf `P = Rs. 50,000` at `R = 4%` per annum (with timely repayment subsidy) for `T = 1 year`, `SI = Rs. 2,000`.\nUnderstanding compound interest helps families avoid high-interest informal lenders charging 24% annually!',
        'ਸਧਾਰਨ ਵਿਆਜ SI = (P × R × T) / 100 ਨਾਲ ਬੈਂਕ ਵਿਆਜ ਦੀ ਗਣਨਾ ਕਰਨੀ ਸਿੱਖੋ ਅਤੇ ਮਹਿੰਗੇ ਕਰਜ਼ਿਆਂ ਤੋਂ ਬਚੋ।',
        JSON.stringify([
          '4% annual KCC rate costs Rs. 2,000 per Rs. 50,000 per year.',
          'Monthly 2% informal interest equals 24%+ annually.',
          'Compound interest grows faster than simple interest over multiple years.'
        ]),
        'Comparing a Nabha cooperative bank loan (4%) against a 2%-per-month loan over 2 years.',
        55
      ],

      // Course 3: Science
      [
        c3, 1,
        'Soil pH & Balanced Nutrient Chemistry',
        'ਮਿੱਟੀ ਦੀ pH ਅਤੇ ਸੰਤੁਲਿਤ ਪੋਸ਼ਕ ਤੱਤ',
        15,
        '### Acids, Bases & Healthy Crops\nThe **pH scale** runs from `0` (strongly acidic) to `14` (strongly alkaline), with `7` as neutral.\n\nMost Punjab wheat and vegetable crops thrive at **pH 6.5 to 7.5**. When soil becomes too alkaline (`pH > 8.5`), adding **gypsum** and organic compost restores balance so roots absorb Nitrogen (N), Phosphorus (P), and Potassium (K).',
        'ਜ਼ਿਆਦਾਤਰ ਫ਼ਸਲਾਂ 6.5 ਤੋਂ 7.5 pH ਵਾਲੀ ਮਿੱਟੀ ਵਿੱਚ ਵਧੀਆ ਹੁੰਦੀਆਂ ਹਨ। ਮਿੱਟੀ ਦੀ ਜਾਂਚ ਨਾਲ ਬੇਲੋੜੀ ਖਾਦ ਬਚਦੀ ਹੈ।',
        JSON.stringify([
          'pH < 7 is acidic, pH = 7 is neutral, pH > 7 is basic/alkaline.',
          'Soil Health Cards save 15–20% on unnecessary fertilizer costs.',
          'Organic manure improves water-holding capacity.'
        ]),
        'Testing school garden soil samples in Alohran using litmus strips and vinegar/baking soda indicators.',
        55
      ],
      [
        c3, 2,
        'Conserving Punjab’s Groundwater Table',
        'ਪੰਜਾਬ ਦੇ ਧਰਤੀ ਹੇਠਲੇ ਪਾਣੀ ਦੀ ਸੰਭਾਲ',
        16,
        '### Every Drop Counts in Patiala District\nGroundwater levels in central Punjab drop by **50–80 cm every year** due to excessive flood irrigation.\n\nScientific solutions include:\n- **Laser Land Levelling** (saves 20–25% water)\n- **Drip & Sprinkler Micro-irrigation** for orchards and vegetables\n- **Rainwater Harvesting Pits** on school rooftops to recharge aquifers during monsoon.',
        'ਲੇਜ਼ਰ ਲੈਂਡ ਲੈਵਲਿੰਗ, ਤੁਪਕਾ ਸਿੰਚਾਈ ਅਤੇ ਸਕੂਲ ਦੀਆਂ ਛੱਤਾਂ ਤੋਂ ਮੀਂਹ ਦੇ ਪਾਣੀ ਦੀ ਸੰਭਾਲ ਨਾਲ ਧਰਤੀ ਹੇਠਲਾ ਪਾਣੀ ਬਚਾਇਆ ਜਾ ਸਕਦਾ ਹੈ।',
        JSON.stringify([
          'Rooftop rainwater harvesting directly replenishes shallow aquifers.',
          'Drip irrigation delivers water directly to root zones with minimal evaporation.',
          'Crop diversification (maize, pulses) reduces water demand.'
        ]),
        'Calculating how much monsoon rain falls on a 200 m² school roof in Bhadson (200 m² × 0.6 m = 120,000 liters!).',
        60
      ],

      // Course 4: English
      [
        c4, 1,
        'Writing Clear School & Scholarship Applications',
        'ਸਕੂਲ ਅਤੇ ਵਜ਼ੀਫ਼ੇ ਲਈ ਅੰਗਰੇਜ਼ੀ ਅਰਜ਼ੀਆਂ ਲਿਖਣਾ',
        14,
        '### Structure of a Formal Application\nA clean formal letter has 5 parts:\n1. **Header**: `To, The Principal, Govt. High School...`\n2. **Date & Subject**: One clear line summarizing your request.\n3. **Salutation**: `Respected Sir/Madam,`\n4. **Body**: Concise reason + dates/details.\n5. **Sign-off**: `Yours obediently, Name, Class, Roll No.`',
        'ਇੱਕ ਸਪਸ਼ਟ ਅੰਗਰੇਜ਼ੀ ਅਰਜ਼ੀ ਦੇ 5 ਮੁੱਖ ਹਿੱਸੇ ਹੁੰਦੇ ਹਨ: ਪਤਾ, ਵਿਸ਼ਾ, ਸਤਿਕਾਰ, ਮੁੱਖ ਵੇਰਵਾ ਅਤੇ ਨਾਮ।',
        JSON.stringify([
          'Always include a concise Subject line.',
          'Keep sentences polite, direct, and grammatical.',
          'Mention Class and Roll Number clearly at the bottom.'
        ]),
        'Drafting a request for extra library computer lab hours before board exams.',
        50
      ],
      [
        c4, 2,
        'Everyday Spoken English & Punjabi Bridges',
        'ਰੋਜ਼ਾਨਾ ਅੰਗਰੇਜ਼ੀ ਬੋਲਚਾਲ ਅਤੇ ਪੰਜਾਬੀ ਅਰਥ',
        14,
        '### Speaking Without Fear\nFluency starts with everyday phrases:\n- *"Could you please explain that step again?"* (ਕਿਰਪਾ ਕਰਕੇ ਇਹ ਕਦਮ ਦੁਬਾਰਾ ਸਮਝਾਓ)\n- *"I would like to borrow a science book."* (ਮੈਂ ਵਿਗਿਆਨ ਦੀ ਕਿਤਾਬ ਲੈਣਾ ਚਾਹੁੰਦਾ/ਚਾਹੁੰਦੀ ਹਾਂ)\n- *"How do we measure this accurately?"* (ਅਸੀਂ ਇਸਨੂੰ ਸਹੀ ਤਰ੍ਹਾਂ ਕਿਵੇਂ ਮਿਣੀਏ?)',
        'ਛੋਟੇ ਅਤੇ ਸਹੀ ਅੰਗਰੇਜ਼ੀ ਵਾਕਾਂ ਦਾ ਰੋਜ਼ਾਨਾ ਅਭਿਆਸ ਝਿਜਕ ਦੂਰ ਕਰਦਾ ਹੈ।',
        JSON.stringify([
          'Polite requests use "Could you please..." or "May I...".',
          'Practice reading 1 paragraph aloud daily for pronunciation.',
          'Mistakes are stepping stones to fluency.'
        ]),
        'Pair-practice roleplay between a Nabha student and a science fair visitor.',
        50
      ],

      // Course 5: Coding & Logic
      [
        c5, 1,
        'Algorithms, Flowcharts & Variables',
        'ਐਲਗੋਰਿਦਮ, ਫਲੋਚਾਰਟ ਅਤੇ ਵੇਰੀਏਬਲ',
        18,
        '### Thinking Like a Backend Engineer\nAn **Algorithm** is a clear step-by-step recipe to solve a problem.\n\nExample: Checking if a student passed an exam:\n```js\nlet marks = 72;\nlet passMark = 40;\nif (marks >= passMark) {\n  console.log("Passed with Merit!");\n} else {\n  console.log("Review lesson & retry");\n}\n```\nVariables (`marks`, `passMark`) store values in memory so logic can make decisions.',
        'ਐਲਗੋਰਿਦਮ ਕਿਸੇ ਸਮੱਸਿਆ ਨੂੰ ਹੱਲ ਕਰਨ ਦੇ ਕਦਮ-ਦਰ-ਕਦਮ ਤਰੀਕੇ ਨੂੰ ਕਹਿੰਦੇ ਹਨ, ਅਤੇ ਵੇਰੀਏਬਲ ਡਾਟਾ ਸੰਭਾਲਦੇ ਹਨ।',
        JSON.stringify([
          'Algorithms are ordered, finite steps with clear inputs and outputs.',
          'Variables hold mutable data; constants hold fixed rules.',
          'Conditionals (if/else) control branching decisions.'
        ]),
        'Writing a step-by-step algorithm to calculate automatic scholarship eligibility in Nabha schools.',
        65
      ],
      [
        c5, 2,
        'Loops & Arrays: Processing Whole Class Scores',
        'ਲੂਪਸ ਅਤੇ ਐਰੇ: ਪੂਰੀ ਜਮਾਤ ਦੇ ਨੰਬਰਾਂ ਦੀ ਗਣਨਾ',
        20,
        '### Repeating Tasks Without Repeating Code\nImagine grading 50 students from Galwatti school. Instead of writing 50 variables, we use an **Array** and a **Loop**:\n```js\nconst scores = [78, 84, 91, 65, 88];\nlet total = 0;\nfor (const s of scores) {\n  total += s;\n}\nconst average = total / scores.length;\n```\nArrays group related items together, and loops process thousands of records in milliseconds!',
        'ਐਰੇ ਕਈ ਮੁੱਲਾਂ ਨੂੰ ਇਕੱਠਾ ਰੱਖਦਾ ਹੈ ਅਤੇ ਲੂਪ ਕੁਝ ਹੀ ਮਿਲੀਸਕਿੰਟਾਂ ਵਿੱਚ ਪੂਰੀ ਜਮਾਤ ਦਾ ਔਸਤ ਕੱਢ ਦਿੰਦਾ ਹੈ।',
        JSON.stringify([
          'Arrays store ordered lists indexed starting at 0.',
          'For-loops iterate through every item automatically.',
          'Dividing sum by array.length computes the class average.'
        ]),
        'Computing average attendance across all 5 Nabha block schools in one loop.',
        70
      ]
    ];

    const lessonIds = lessonsData.map((l) => Number(insertLesson.run(...l).lastInsertRowid));

    // 5. Interactive Learning Activities
    const insertActivity = db.prepare(`
      INSERT INTO activities (course_id, title, title_pa, activity_type, difficulty, instructions, payload_json, xp_reward)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const a1 = Number(insertActivity.run(
      c1,
      'Cyber Safety Concept Matcher',
      'ਸਾਈਬਰ ਸੁਰੱਖਿਆ ਜੋੜ ਮੇਲ',
      'match',
      'Interactive',
      'Match each rural digital scenario on the left with the safest action on the right.',
      JSON.stringify({
        pairs: [
          { id: 'p1', left: 'Caller asks for 6-digit OTP for "KYC"', right: 'Hang up immediately — never share OTP' },
          { id: 'p2', left: 'Stranger sends QR code to "send you prize"', right: 'Refuse — QR + PIN always deducts money' },
          { id: 'p3', left: 'Downloading school board marksheet', right: 'Use official DigiLocker (.gov.in) portal' },
          { id: 'p4', left: 'Studying lessons in low-network village', right: 'Save Offline Bundle over school Wi-Fi' }
        ]
      }),
      60
    ).lastInsertRowid);

    const a2 = Number(insertActivity.run(
      c2,
      'Mandi & Mensuration Fill-in-the-Blanks',
      'ਮੰਡੀ ਅਤੇ ਮਿਣਤੀ ਖਾਲੀ ਥਾਵਾਂ ਭਰੋ',
      'fill_blank',
      'Practice',
      'Complete the practical farm math calculations accurately.',
      JSON.stringify({
        items: [
          { id: 'f1', prompt: '1 Hectare equals _____ square meters.', answer: '10000', hint: '100m × 100m' },
          { id: 'f2', prompt: 'If wheat sells for Rs. 2,000/quintal, 15 quintals earn Rs. _____.', answer: '30000', hint: '15 × 2000' },
          { id: 'f3', prompt: 'Simple interest on Rs. 10,000 at 5% for 2 years is Rs. _____.', answer: '1000', hint: '(P × R × T) / 100' }
        ]
      }),
      70
    ).lastInsertRowid);

    const a3 = Number(insertActivity.run(
      c3,
      'Soil & Water Science Flashcards',
      'ਮਿੱਟੀ ਅਤੇ ਪਾਣੀ ਵਿਗਿਆਨ ਫਲੈਸ਼ਕਾਰਡ',
      'flashcards',
      'Mastery',
      'Flip each card to review the scientific principle and mark how confident you feel.',
      JSON.stringify({
        cards: [
          { id: 'fc1', front: 'Ideal Soil pH for Wheat in Punjab', back: 'pH 6.5 to 7.5 (Neutral to slightly acidic/alkaline balance)' },
          { id: 'fc2', front: 'How Laser Land Levelling saves water', back: 'Eliminates uneven high/low spots so irrigation spreads evenly, saving 20–25% water' },
          { id: 'fc3', front: 'Why add Gypsum to alkaline soil?', back: 'Displaces excess sodium ions and lowers high soil pH (>8.5)' },
          { id: 'fc4', front: 'Monsoon water from a 100 m² roof (50 cm rain)', back: '100 × 0.5 = 50 cubic meters = 50,000 liters recharged!' }
        ]
      }),
      50
    ).lastInsertRowid);

    const a4 = Number(insertActivity.run(
      c4,
      'Bilingual Vocabulary Bridge (EN ↔ PA)',
      'ਅੰਗਰੇਜ਼ੀ-ਪੰਜਾਬੀ ਸ਼ਬਦ-ਕੋਸ਼ ਅਭਿਆਸ',
      'match',
      'Interactive',
      'Connect each English academic term with its Gurmukhi Punjabi meaning.',
      JSON.stringify({
        pairs: [
          { id: 'v1', left: 'Conservation', right: 'ਸੰਭਾਲ (Careful protection of resources)' },
          { id: 'v2', left: 'Scholarship', right: 'ਵਜ਼ੀਫ਼ਾ (Financial aid for students)' },
          { id: 'v3', left: 'Algorithm', right: 'ਕਦਮ-ਦਰ-ਕਦਮ ਵਿਧੀ (Step-by-step method)' },
          { id: 'v4', left: 'Application', right: 'ਅਰਜ਼ੀ (Formal written request)' }
        ]
      }),
      55
    ).lastInsertRowid);

    const a5 = Number(insertActivity.run(
      c5,
      'Code Output Predictor Lab',
      'ਕੋਡ ਆਉਟਪੁੱਟ ਅਭਿਆਸ ਲੈਬ',
      'logic_lab',
      'Challenge',
      'Trace the JavaScript logic carefully and enter the exact printed output.',
      JSON.stringify({
        challenges: [
          {
            id: 'l1',
            code: 'let crops = 3;\ncrops = crops + 2;\nconsole.log(crops * 10);',
            question: 'What number does console.log output?',
            answer: '50'
          },
          {
            id: 'l2',
            code: 'const marks = [40, 60, 80];\nconsole.log(marks.length);',
            question: 'What is the value of marks.length?',
            answer: '3'
          },
          {
            id: 'l3',
            code: 'let waterSaved = 120;\nif (waterSaved >= 100) {\n  console.log("GOLD");\n} else {\n  console.log("SILVER");\n}',
            question: 'Which badge string is logged?',
            answer: 'GOLD'
          }
        ]
      }),
      80
    ).lastInsertRowid);

    // 6. Assessments & Questions
    const insertAssessment = db.prepare(`
      INSERT INTO assessments (course_id, title, title_pa, grade, duration_minutes, pass_percentage, total_marks, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertQuestion = db.prepare(`
      INSERT INTO assessment_questions (assessment_id, order_index, question_text, question_pa, options_json, correct_index, explanation, marks)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const q1Id = Number(insertAssessment.run(c1, 'Digital Literacy & Cyber Safety Exam', 'ਡਿਜੀਟਲ ਸਾਖਰਤਾ ਅਤੇ ਸਾਈਬਰ ਸੁਰੱਖਿਆ ਪ੍ਰੀਖਿਆ', 8, 12, 60, 20, teacherId).lastInsertRowid);
    [
      [1, 'When someone sends you money via UPI, what must you enter?', 'ਜਦੋਂ ਕੋਈ ਤੁਹਾਨੂੰ UPI ਰਾਹੀਂ ਪੈਸੇ ਭੇਜਦਾ ਹੈ, ਤਾਂ ਤੁਹਾਨੂੰ ਕੀ ਦਰਜ ਕਰਨਾ ਹੁੰਦਾ ਹੈ?', ['Your 4-digit UPI PIN', 'Your bank password', 'Nothing — PIN is only for sending money', 'Your Aadhaar OTP'], 2, 'You never need to enter a UPI PIN or OTP to receive money.', 4],
      [2, 'Which domain ending indicates an authentic Indian Government portal?', 'ਕਿਹੜਾ ਡੋਮੇਨ ਅਸਲੀ ਭਾਰਤੀ ਸਰਕਾਰੀ ਪੋਰਟਲ ਦੀ ਪਛਾਣ ਹੈ?', ['.com', '.gov.in', '.free.biz', '.xyz'], 1, 'Official citizen and scholarship portals end in .gov.in or .nic.in.', 4],
      [3, 'Why do offline-first learning apps cache lessons on the device?', 'ਆਫ਼ਲਾਈਨ-ਫਸਟ ਲਰਨਿੰਗ ਐਪਸ ਪਾਠਾਂ ਨੂੰ ਡਿਵਾਈਸ ਵਿੱਚ ਕਿਉਂ ਸੰਭਾਲਦੀਆਂ ਹਨ?', ['To drain battery faster', 'So students can study without active mobile internet', 'To delete photos', 'To bypass school exams'], 1, 'Local caching lets rural students learn smoothly even in zero-signal zones.', 4],
      [4, 'What is India’s national helpline number to report cyber financial fraud?', 'ਸਾਈਬਰ ਵਿੱਤੀ ਧੋਖਾਧੜੀ ਦੀ ਰਿਪੋਰਟ ਕਰਨ ਲਈ ਰਾਸ਼ਟਰੀ ਹੈਲਪਲਾਈਨ ਨੰਬਰ ਕੀ ਹੈ?', ['100', '1930', '108', '1999'], 1, 'Dial 1930 immediately or visit cybercrime.gov.in to freeze fraudulent transactions.', 4],
      [5, 'Which memory preserves your downloaded textbooks after you power off the phone?', 'ਫ਼ੋਨ ਬੰਦ ਕਰਨ ਤੋਂ ਬਾਅਦ ਵੀ ਕਿਹੜੀ ਮੈਮੋਰੀ ਤੁਹਾਡੀਆਂ ਕਿਤਾਬਾਂ ਸੰਭਾਲ ਕੇ ਰੱਖਦੀ ਹੈ?', ['RAM', 'CPU Cache', 'Internal Storage (ROM)', 'Screen buffer'], 2, 'Internal non-volatile storage keeps files safely when powered off.', 4]
    ].forEach((q) => insertQuestion.run(q1Id, q[0], q[1], q[2], JSON.stringify(q[3]), q[4], q[5], q[6]));

    const q2Id = Number(insertAssessment.run(c2, 'Agricultural Math & Mensuration Quiz', 'ਖੇਤੀਬਾੜੀ ਗਣਿਤ ਅਤੇ ਮਿਣਤੀ ਟੈਸਟ', 8, 15, 60, 20, teacherId).lastInsertRowid);
    [
      [1, 'A rectangular field in Nabha measures 100 m by 50 m. What is its area?', 'ਨਾਭਾ ਵਿੱਚ ਇੱਕ ਆਇਤਾਕਾਰ ਖੇਤ 100 ਮੀ. × 50 ਮੀ. ਹੈ। ਇਸਦਾ ਖੇਤਰਫਲ ਕੀ ਹੈ?', ['150 m²', '500 m²', '5,000 m²', '50,000 m²'], 2, 'Area = Length × Width = 100 × 50 = 5,000 square meters (0.5 hectares).', 4],
      [2, 'How many square meters make 1 full Hectare?', '1 ਹੈਕਟੇਅਰ ਵਿੱਚ ਕਿੰਨੇ ਵਰਗ ਮੀਟਰ ਹੁੰਦੇ ਹਨ?', ['1,000 m²', '4,047 m²', '10,000 m²', '100,000 m²'], 2, '1 Hectare = 100m × 100m = 10,000 m² (~2.47 acres).', 4],
      [3, 'If input cost is Rs. 40,000 and harvest sells for Rs. 50,000, what is the Profit %?', 'ਜੇ ਲਾਗਤ 40,000 ਰੁਪਏ ਅਤੇ ਵਿਕਰੀ 50,000 ਰੁਪਏ ਹੈ, ਤਾਂ ਲਾਭ % ਕੀ ਹੈ?', ['10%', '20%', '25%', '40%'], 2, 'Profit = 10,000. Profit % = (10,000 / 40,000) × 100 = 25%.', 4],
      [4, 'Calculate Simple Interest on Rs. 25,000 at 4% per annum for 2 years.', '25,000 ਰੁਪਏ ‘ਤੇ 4% ਸਾਲਾਨਾ ਦਰ ਨਾਲ 2 ਸਾਲਾਂ ਦਾ ਸਧਾਰਨ ਵਿਆਜ ਕੀ ਹੋਵੇਗਾ?', ['Rs. 1,000', 'Rs. 2,000', 'Rs. 2,500', 'Rs. 4,000'], 1, 'SI = (25,000 × 4 × 2) / 100 = Rs. 2,000.', 4],
      [5, 'Which is larger: 1 Hectare or 2 Acres?', 'ਇਨ੍ਹਾਂ ਵਿੱਚੋਂ ਕਿਹੜਾ ਵੱਡਾ ਹੈ: 1 ਹੈਕਟੇਅਰ ਜਾਂ 2 ਏਕੜ?', ['2 Acres', '1 Hectare (~2.47 Acres)', 'Both are equal', 'Cannot compare'], 1, '1 Hectare equals approximately 2.471 Acres, which is larger than 2 Acres.', 4]
    ].forEach((q) => insertQuestion.run(q2Id, q[0], q[1], q[2], JSON.stringify(q[3]), q[4], q[5], q[6]));

    const q3Id = Number(insertAssessment.run(c3, 'Soil Science & Water Conservation Assessment', 'ਮਿੱਟੀ ਵਿਗਿਆਨ ਅਤੇ ਪਾਣੀ ਸੰਭਾਲ ਪ੍ਰੀਖਿਆ', 8, 12, 60, 16, teacherId).lastInsertRowid);
    [
      [1, 'What is the pH of pure neutral water?', 'ਸ਼ੁੱਧ ਨਿਰਪੱਖ ਪਾਣੀ ਦਾ pH ਮੁੱਲ ਕੀ ਹੁੰਦਾ ਹੈ?', ['pH 3', 'pH 7', 'pH 10', 'pH 14'], 1, '7 is neutral on the 0–14 pH scale.', 4],
      [2, 'Which irrigation method delivers water directly to plant roots with minimal evaporation?', 'ਕਿਹੜੀ ਸਿੰਚਾਈ ਵਿਧੀ ਪਾਣੀ ਨੂੰ ਸਿੱਧਾ ਜੜ੍ਹਾਂ ਤੱਕ ਪਹੁੰਚਾਉਂਦੀ ਹੈ?', ['Flood irrigation', 'Drip micro-irrigation', 'Canal overflow', 'Open channel'], 1, 'Drip irrigation minimizes evaporation and saves up to 50% water.', 4],
      [3, 'If 0.5 meters of rain falls on a 100 m² school roof, how many liters can be harvested?', 'ਜੇ 100 ਵਰਗ ਮੀ. ਛੱਤ ‘ਤੇ 0.5 ਮੀ. ਮੀਂਹ ਪਵੇ, ਤਾਂ ਕਿੰਨਾ ਪਾਣੀ ਇਕੱਠਾ ਹੋਵੇਗਾ?', ['500 liters', '5,000 liters', '50,000 liters', '500,000 liters'], 2, 'Volume = 100 × 0.5 = 50 m³. Since 1 m³ = 1,000 liters, total = 50,000 liters.', 4],
      [4, 'Why should farmers get a Soil Health Card before buying fertilizers?', 'ਖਾਦ ਖਰੀਦਣ ਤੋਂ ਪਹਿਲਾਂ ਮਿੱਟੀ ਸਿਹਤ ਕਾਰਡ ਕਿਉਂ ਜ਼ਰੂਰੀ ਹੈ?', ['To guess randomly', 'To apply only the exact nutrients the soil lacks', 'To increase chemical usage', 'To raise soil salinity'], 1, 'Testing prevents excess urea use and saves money while protecting soil microbes.', 4]
    ].forEach((q) => insertQuestion.run(q3Id, q[0], q[1], q[2], JSON.stringify(q[3]), q[4], q[5], q[6]));

    const q4Id = Number(insertAssessment.run(c5, 'Coding & Logic Fundamentals Check', 'ਕੋਡਿੰਗ ਅਤੇ ਤਰਕ ਜਾਂਚ', 9, 15, 60, 16, teacherId).lastInsertRowid);
    [
      [1, 'In JavaScript, what index does the FIRST element of an array have?', 'JavaScript ਵਿੱਚ ਐਰੇ ਦੇ ਪਹਿਲੇ ਤੱਤ ਦਾ ਇੰਡੈਕਸ ਕੀ ਹੁੰਦਾ ਹੈ?', ['1', '0', '-1', 'first'], 1, 'Arrays are zero-indexed, so the first element is always at index 0.', 4],
      [2, 'What does an if/else statement allow a program to do?', 'if/else ਸਟੇਟਮੈਂਟ ਪ੍ਰੋਗਰਾਮ ਨੂੰ ਕੀ ਕਰਨ ਦੀ ਸਮਰੱਥਾ ਦਿੰਦੀ ਹੈ?', ['Store numbers forever', 'Make branching decisions based on conditions', 'Connect hardware cables', 'Slow down execution'], 1, 'Conditionals evaluate true/false expressions to choose an execution path.', 4],
      [3, 'Why use a loop to average 200 students’ test scores?', '200 ਵਿਦਿਆਰਥੀਆਂ ਦੇ ਅੰਕਾਂ ਦੀ ਔਸਤ ਕੱਢਣ ਲਈ ਲੂਪ ਕਿਉਂ ਵਰਤਦੇ ਹਾਂ?', ['It repeats the addition cleanly without duplicating code', 'It deletes half the marks', 'It only works for 2 students', 'It avoids using variables'], 0, 'Loops automate repetitive operations cleanly and reliably.', 4],
      [4, 'What is the output of `let x = 8; if (x > 5) { console.log(x * 2); }`?', '`let x = 8; if (x > 5) { console.log(x * 2); }` ਦਾ ਨਤੀਜਾ ਕੀ ਹੋਵੇਗਾ?', ['8', '10', '16', '5'], 2, 'Since 8 > 5 is true, x * 2 = 16 is logged.', 4]
    ].forEach((q) => insertQuestion.run(q4Id, q[0], q[1], q[2], JSON.stringify(q[3]), q[4], q[5], q[6]));

    // 7. Badges
    const insertBadge = db.prepare(`
      INSERT INTO badges (code, name, name_pa, description, icon, tier, xp_threshold)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const b1 = Number(insertBadge.run('first_lesson', 'Nabha Pioneer', 'ਨਾਭਾ ਮੋਢੀ', 'Completed your first digital learning module.', '🌱', 'bronze', 50).lastInsertRowid);
    const b2 = Number(insertBadge.run('streak_7', 'Harvest Streak', 'ਲਗਾਤਾਰ ਮਿਹਨਤ', 'Maintained 7+ consecutive days of active study.', '🔥', 'silver', 200).lastInsertRowid);
    const b3 = Number(insertBadge.run('quiz_maestro', 'Assessment Maestro', 'ਪ੍ਰੀਖਿਆ ਮਾਹਰ', 'Scored 80%+ in a Nabha Vidya assessment.', '🏆', 'gold', 300).lastInsertRowid);
    const b4 = Number(insertBadge.run('royal_scholar', 'Patiala Royal Scholar', 'ਪਟਿਆਲਾ ਸ਼ਾਹੀ ਵਿਦਵਾਨ', 'Reached 400+ XP across STEM & Digital modules.', '👑', 'royal', 400).lastInsertRowid);

    // 8. Seed realistic student progress so Dashboards & Analytics shine immediately
    const insertProgress = db.prepare(`
      INSERT INTO lesson_progress (user_id, lesson_id, course_id, status, time_spent_seconds, completed_at)
      VALUES (?, ?, ?, 'completed', ?, datetime('now', ?))
    `);
    insertProgress.run(simranId, lessonIds[0], c1, 680, '-4 days');
    insertProgress.run(simranId, lessonIds[1], c1, 820, '-3 days');
    insertProgress.run(simranId, lessonIds[2], c1, 740, '-2 days');
    insertProgress.run(simranId, lessonIds[3], c2, 910, '-1 days');
    insertProgress.run(simranId, lessonIds[6], c3, 760, '-6 hours');

    insertProgress.run(harpreetId, lessonIds[0], c1, 610, '-5 days');
    insertProgress.run(harpreetId, lessonIds[3], c2, 850, '-2 days');
    insertProgress.run(harpreetId, lessonIds[10], c5, 980, '-1 days');

    insertProgress.run(manpreetId, lessonIds[0], c1, 700, '-3 days');
    insertProgress.run(manpreetId, lessonIds[8], c4, 620, '-1 days');

    const insertActAttempt = db.prepare(`
      INSERT INTO activity_attempts (user_id, activity_id, score, max_score, accuracy_pct, xp_earned, answers_json, completed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now', ?))
    `);
    insertActAttempt.run(simranId, a1, 4, 4, 100, 60, '{"perfect":true}', '-2 days');
    insertActAttempt.run(simranId, a2, 3, 3, 100, 70, '{"perfect":true}', '-1 days');
    insertActAttempt.run(harpreetId, a5, 2, 3, 67, 55, '{"l1":"50","l2":"3"}', '-1 days');

    const insertSub = db.prepare(`
      INSERT INTO assessment_submissions (user_id, assessment_id, score, total_marks, percentage, passed, answers_json, time_taken_seconds, submitted_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now', ?))
    `);
    insertSub.run(simranId, q1Id, 20, 20, 100, 1, '[2,1,1,1,2]', 340, '-2 days');
    insertSub.run(simranId, q2Id, 16, 20, 80, 1, '[2,2,2,1,0]', 420, '-1 days');
    insertSub.run(harpreetId, q1Id, 16, 20, 80, 1, '[2,1,1,0,2]', 390, '-3 days');
    insertSub.run(harpreetId, q4Id, 12, 16, 75, 1, '[1,1,0,0]', 410, '-1 days');
    insertSub.run(manpreetId, q1Id, 12, 20, 60, 1, '[2,1,0,1,0]', 460, '-2 days');

    const insertUserBadge = db.prepare('INSERT INTO user_badges (user_id, badge_id) VALUES (?, ?)');
    insertUserBadge.run(simranId, b1);
    insertUserBadge.run(simranId, b2);
    insertUserBadge.run(simranId, b3);
    insertUserBadge.run(simranId, b4);
    insertUserBadge.run(harpreetId, b1);
    insertUserBadge.run(manpreetId, b1);

    const insertAudit = db.prepare(`
      INSERT INTO audit_logs (user_id, action, resource, details_json, ip_address, created_at)
      VALUES (?, ?, ?, ?, '127.0.0.1', datetime('now', ?))
    `);
    insertAudit.run(teacherId, 'PUBLISH_COURSE', 'courses/digital-literacy-nabha', '{"grade":8,"offlineReady":true}', '-5 days');
    insertAudit.run(simranId, 'COMPLETE_ASSESSMENT', `assessments/${q1Id}`, '{"score":20,"percentage":100}', '-2 days');
    insertAudit.run(adminId, 'SYNC_SCHOOL_DIRECTORY', 'schools/nabha-cluster', '{"schools":5}', '-1 days');

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

module.exports = { seedDatabase };
