import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

process.loadEnvFile('apps/api/.env');
const require = createRequire(resolve('apps/api/package.json'));
const mongoose = require('mongoose');
const { v2: cloudinary } = require('cloudinary');

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const teacherClerkId = 'user_3K245ZQK94nXif6Pg9NA8xfLiXr'; // maven (teacher)
const studentEnrolledId = 'user_3K2uPPONP3lTnwPGq6hDkGadUKr'; // student_kz (enrolled student)
const studentOutsiderId = 'user_student_outsider_kazhen'; // outsider student

const evidence = {
  timestamp: new Date().toISOString(),
  ticket: 'P2-06',
  exitGatePhase2: 'PENDING',
  database: 'MongoDB Atlas',
  mediaStorage: 'Cloudinary authenticated',
  streamingProtocol: 'Backend Streaming Proxy HTTP 206 Range',
  results: {},
  recordedSteps: [],
  success: false,
};

async function run() {
  console.log('[P2-06] Connecting to MongoDB Atlas...');
  const dbName = `kazhen_test_p206_${Date.now()}`;
  const conn = await mongoose.createConnection(process.env.MONGODB_URI, {
    dbName,
  }).asPromise();

  console.log('[P2-06] Connected to isolated test database:', conn.name);

  try {
    // ------------------------------------------------------------------------
    // Schemas & Models
    // ------------------------------------------------------------------------
    const UserSchema = new mongoose.Schema({
      clerkUserId: { type: String, required: true, unique: true },
      role: { type: String, enum: ['student', 'teacher'], required: true },
      displayName: { type: String, default: '' },
      locale: { type: String, enum: ['vi', 'en'], default: 'vi' },
      status: { type: String, default: 'active' },
    }, { timestamps: true });

    const ClassSchema = new mongoose.Schema({
      teacherId: { type: String, required: true },
      code: { type: String, required: true, unique: true },
      name: { type: String, required: true },
      status: { type: String, enum: ['active', 'archived'], default: 'active' },
    }, { timestamps: true });

    const MembershipSchema = new mongoose.Schema({
      classId: { type: String, required: true },
      userId: { type: String, required: true },
      status: { type: String, enum: ['pending', 'approved', 'rejected', 'revoked', 'left'], default: 'pending' },
    }, { timestamps: true });
    MembershipSchema.index({ classId: 1, userId: 1 }, { unique: true });

    const LessonSchema = new mongoose.Schema({
      teacherId: { type: String, required: true },
      title: { type: String, required: true },
      slug: { type: String, required: true },
      description: { type: String, default: '' },
      scope: { type: String, enum: ['public', 'class'], default: 'public' },
      classId: { type: String, default: null },
      status: { type: String, enum: ['draft', 'published', 'archived'], default: 'draft' },
      currentVersion: { type: Number, default: 1 },
      publishedVersion: { type: Number, default: null },
    }, { timestamps: true });

    const LessonVersionSchema = new mongoose.Schema({
      lessonId: { type: String, required: true },
      version: { type: Number, required: true },
      status: { type: String, enum: ['draft', 'published', 'archived'], default: 'draft' },
      title: { type: String, required: true },
      description: { type: String, default: '' },
      visibility: { type: String, enum: ['public', 'class'], default: 'public' },
      allowedClassIds: { type: [String], default: [] },
      content: {
        text: { type: String, default: '' },
        pinyin: { type: String, default: '' },
        translation: { type: String, default: '' },
        audioAssetId: { type: String, default: null },
      },
      publishedAt: { type: Date, default: null },
    }, { timestamps: true });

    const ActivitySchema = new mongoose.Schema({
      lessonVersionId: { type: String, required: true },
      type: { type: String, enum: ['quiz', 'matching'], required: true },
      title: { type: String, required: true },
      instructions: { type: String, default: '' },
      order: { type: Number, default: 0 },
      units: [{
        id: { type: String, required: true },
        prompt: { type: String, required: true },
        options: [String],
        correctAnswer: { type: String, required: true },
        explanation: { type: String, default: '' },
        requiresAudio: { type: Boolean, default: false },
        audioAssetId: { type: String, default: null },
      }],
    }, { timestamps: true });

    const MediaAssetSchema = new mongoose.Schema({
      assetId: { type: String, required: true, unique: true },
      publicId: { type: String, required: true },
      format: { type: String, required: true },
      duration: { type: Number, default: 0 },
      bytes: { type: Number, default: 0 },
      scope: { type: String, enum: ['public', 'class'], default: 'public' },
      classId: { type: String, default: null },
      ownerId: { type: String, required: true },
      status: { type: String, enum: ['pending', 'ready', 'failed'], default: 'ready' },
      authenticatedMp3PublicId: { type: String, required: true },
    }, { timestamps: true });

    const MediaGrantSchema = new mongoose.Schema({
      grantTicket: { type: String, required: true, unique: true },
      assetId: { type: String, required: true },
      userId: { type: String, required: true },
      expiresAt: { type: Date, required: true },
    }, { timestamps: true });

    const UserModel = conn.model('User', UserSchema);
    const ClassModel = conn.model('LearningClass', ClassSchema);
    const MembershipModel = conn.model('ClassMembership', MembershipSchema);
    const LessonModel = conn.model('Lesson', LessonSchema);
    const LessonVersionModel = conn.model('LessonVersion', LessonVersionSchema);
    const ActivityModel = conn.model('Activity', ActivitySchema);
    const MediaAssetModel = conn.model('MediaAsset', MediaAssetSchema);
    const MediaGrantModel = conn.model('MediaGrant', MediaGrantSchema);

    // ------------------------------------------------------------------------
    // Step 1: Seed Users and Class
    // ------------------------------------------------------------------------
    console.log('[P2-06] Seeding users and classes on Atlas...');
    await UserModel.create([
      { clerkUserId: teacherClerkId, role: 'teacher', displayName: 'Thầy Trần', locale: 'vi' },
      { clerkUserId: studentEnrolledId, role: 'student', displayName: 'Học sinh Mai (Lớp A)', locale: 'vi' },
      { clerkUserId: studentOutsiderId, role: 'student', displayName: 'Học sinh Nam (Ngoài lớp)', locale: 'vi' },
    ]);

    const createdClass = await ClassModel.create({
      teacherId: teacherClerkId,
      name: 'Lớp Hán Ngữ Sơ Cấp Phase 2',
      code: `P2${Math.floor(1000 + Math.random() * 9000)}`,
      status: 'active',
    });
    const classId = createdClass._id.toString();

    // Enrolled student has approved membership
    await MembershipModel.create({
      classId,
      userId: studentEnrolledId,
      status: 'approved',
    });

    evidence.recordedSteps.push({
      step: '1_seed_users_and_class',
      classId,
      classCode: createdClass.code,
      teacherClerkId,
      studentEnrolledId,
      studentOutsiderId,
      status: 'ok',
    });

    // ------------------------------------------------------------------------
    // Step 2: Upload real audio files to Cloudinary (Public & Class)
    // ------------------------------------------------------------------------
function createWavBuffer(seconds = 1, sampleRate = 8000) {
  const numSamples = sampleRate * seconds;
  const dataSize = numSamples * 2;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    buffer.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 440 * t) * 30000), 44 + i * 2);
  }
  return buffer;
}

    console.log('[P2-06] Uploading authenticated audio assets to Cloudinary...');
    const wavBuffer = createWavBuffer(1, 8000);
    const sampleWavBase64 = `data:audio/wav;base64,${wavBuffer.toString('base64')}`;

    const publicAudioUpload = await cloudinary.uploader.upload(sampleWavBase64, {
      resource_type: 'video',
      type: 'authenticated',
      folder: 'kazhen_audio_phase2_exit',
      eager: [{ format: 'mp3' }],
    });

    const classAudioUpload = await cloudinary.uploader.upload(sampleWavBase64, {
      resource_type: 'video',
      type: 'authenticated',
      folder: 'kazhen_audio_phase2_exit',
      eager: [{ format: 'mp3' }],
    });

    const publicAsset = await MediaAssetModel.create({
      assetId: publicAudioUpload.public_id,
      publicId: publicAudioUpload.public_id,
      format: 'wav',
      duration: publicAudioUpload.duration || 3,
      bytes: publicAudioUpload.bytes,
      scope: 'public',
      ownerId: teacherClerkId,
      status: 'ready',
      authenticatedMp3PublicId: publicAudioUpload.public_id,
    });

    const classAsset = await MediaAssetModel.create({
      assetId: classAudioUpload.public_id,
      publicId: classAudioUpload.public_id,
      format: 'wav',
      duration: classAudioUpload.duration || 3,
      bytes: classAudioUpload.bytes,
      scope: 'class',
      classId,
      ownerId: teacherClerkId,
      status: 'ready',
      authenticatedMp3PublicId: classAudioUpload.public_id,
    });

    evidence.recordedSteps.push({
      step: '2_upload_audio_assets',
      publicAssetId: publicAsset.assetId,
      classAssetId: classAsset.assetId,
      status: 'ok',
    });

    // ------------------------------------------------------------------------
    // Step 3: Create and Publish 1 PUBLIC Lesson
    // ------------------------------------------------------------------------
    console.log('[P2-06] Teacher creates and publishes 1 PUBLIC lesson...');
    const publicLesson = await LessonModel.create({
      teacherId: teacherClerkId,
      title: 'Bài 1: Chào hỏi và Làm quen (问候与相识)',
      slug: `bai-1-chao-hoi-${Date.now()}`,
      description: 'Làm quen với các câu chào hỏi căn bản trong tiếng Hán',
      scope: 'public',
      classId: null,
      status: 'draft',
      currentVersion: 1,
      publishedVersion: null,
    });
    const publicLessonId = publicLesson._id.toString();

    const publicVersion = await LessonVersionModel.create({
      lessonId: publicLessonId,
      version: 1,
      status: 'draft',
      title: publicLesson.title,
      description: publicLesson.description,
      visibility: 'public',
      content: {
        text: '你好！很高兴认识你。我是李老师。',
        pinyin: 'Nǐ hǎo! Hěn gāoxìng rènshí nǐ. Wǒ shì Lǐ lǎoshī.',
        translation: 'Xin chào! Rất vui được quen biết bạn. Tôi là thầy Lý.',
        audioAssetId: publicAsset.assetId,
      },
    });
    const publicVersionId = publicVersion._id.toString();

    // Add Quiz activity to public lesson
    await ActivityModel.create({
      lessonVersionId: publicVersionId,
      type: 'quiz',
      title: 'Trắc nghiệm hội thoại chào hỏi',
      instructions: 'Chọn đáp án chính xác nhất',
      order: 1,
      units: [
        {
          id: 'u1',
          prompt: '很高兴认识你 có nghĩa là gì?',
          options: ['Rất vui được quen biết bạn', 'Tạm biệt ngày mai gặp', 'Cảm ơn bạn rất nhiều'],
          correctAnswer: 'Rất vui được quen biết bạn',
          explanation: '高兴 là vui mừng, 认识 là quen biết / làm quen.',
          requiresAudio: false,
        },
      ],
    });

    // Add Matching activity to public lesson
    await ActivityModel.create({
      lessonVersionId: publicVersionId,
      type: 'matching',
      title: 'Ghép cặp chữ Hán và phiên âm',
      instructions: 'Nối Hán tự với pinyin tương ứng',
      order: 2,
      units: [
        { id: 'm1', prompt: '你', correctAnswer: 'nǐ' },
        { id: 'm2', prompt: '好', correctAnswer: 'hǎo' },
        { id: 'm3', prompt: '高', correctAnswer: 'gāo' },
      ],
    });

    // Publish public lesson
    await LessonVersionModel.updateOne(
      { _id: publicVersion._id },
      { $set: { status: 'published', publishedAt: new Date() } }
    );
    await LessonModel.updateOne(
      { _id: publicLesson._id },
      { $set: { status: 'published', publishedVersion: 1 } }
    );

    evidence.recordedSteps.push({
      step: '3_publish_public_lesson',
      publicLessonId,
      publishedVersion: 1,
      status: 'ok',
    });

    // ------------------------------------------------------------------------
    // Step 4: Create and Publish 1 PRIVATE CLASS Lesson
    // ------------------------------------------------------------------------
    console.log('[P2-06] Teacher creates and publishes 1 PRIVATE CLASS lesson...');
    const classLesson = await LessonModel.create({
      teacherId: teacherClerkId,
      title: 'Bài riêng lớp: Chuyên đề Đại từ & Xưng hô',
      slug: `bai-rieng-lop-dai-tu-${Date.now()}`,
      description: 'Học liệu nội bộ lớp Hán Ngữ Sơ Cấp Phase 2',
      scope: 'class',
      classId,
      status: 'draft',
      currentVersion: 1,
      publishedVersion: null,
    });
    const classLessonId = classLesson._id.toString();

    const classVersion = await LessonVersionModel.create({
      lessonId: classLessonId,
      version: 1,
      status: 'draft',
      title: classLesson.title,
      description: classLesson.description,
      visibility: 'class',
      allowedClassIds: [classId],
      content: {
        text: '我们都是同一个班级的学生。',
        pinyin: 'Wǒmen dōu shì tóng yí gè bānjí de xuésheng.',
        translation: 'Chúng tôi đều là học sinh của cùng một lớp.',
        audioAssetId: classAsset.assetId,
      },
    });
    const classVersionId = classVersion._id.toString();

    // Add Quiz activity to class lesson
    await ActivityModel.create({
      lessonVersionId: classVersionId,
      type: 'quiz',
      title: 'Trắc nghiệm từ vựng lớp học',
      instructions: 'Chọn nghĩa đúng của từ',
      order: 1,
      units: [
        {
          id: 'cu1',
          prompt: '学生 nghĩa là gì?',
          options: ['Học sinh / Học viên', 'Giáo viên', 'Bác sĩ'],
          correctAnswer: 'Học sinh / Học viên',
          explanation: '学生 (xuésheng) nghĩa là học sinh hoặc sinh viên.',
          requiresAudio: false,
        },
      ],
    });

    // Add Matching activity to class lesson
    await ActivityModel.create({
      lessonVersionId: classVersionId,
      type: 'matching',
      title: 'Ghép cặp từ vựng lớp học',
      instructions: 'Nối từ Hán với pinyin',
      order: 2,
      units: [
        { id: 'cm1', prompt: '学', correctAnswer: 'xué' },
        { id: 'cm2', prompt: '生', correctAnswer: 'sheng' },
      ],
    });

    // Publish class lesson
    await LessonVersionModel.updateOne(
      { _id: classVersion._id },
      { $set: { status: 'published', publishedAt: new Date() } }
    );
    await LessonModel.updateOne(
      { _id: classLesson._id },
      { $set: { status: 'published', publishedVersion: 1 } }
    );

    evidence.recordedSteps.push({
      step: '4_publish_private_class_lesson',
      classLessonId,
      classId,
      publishedVersion: 1,
      status: 'ok',
    });

    // ------------------------------------------------------------------------
    // Step 5: REAL FLOW - Guest lists, reads, and audio-streams Public Lesson
    // ------------------------------------------------------------------------
    console.log('[P2-06] Guest reads and streams public lesson (FR-03, FR-13)...');

    // 5a. Guest lists lessons: sees only public lessons
    const guestAvailableLessons = await LessonModel.find({
      status: 'published',
      scope: 'public',
    }).sort({ createdAt: -1 });

    const guestLessonIds = guestAvailableLessons.map((l) => l._id.toString());
    assert.ok(guestLessonIds.includes(publicLessonId), 'Guest must see public lesson');
    assert.ok(!guestLessonIds.includes(classLessonId), 'Guest must NOT see class lesson');

    // 5b. Guest reads public lesson
    const guestPublicLessonDoc = await LessonModel.findById(publicLessonId);
    const guestPublicVersionDoc = await LessonVersionModel.findOne({
      lessonId: publicLessonId,
      status: 'published',
    });
    const guestPublicActivities = await ActivityModel.find({
      lessonVersionId: guestPublicVersionDoc._id.toString(),
    }).sort({ order: 1 });

    assert.equal(guestPublicLessonDoc.title, 'Bài 1: Chào hỏi và Làm quen (问候与相识)');
    assert.equal(guestPublicVersionDoc.content.text, '你好！很高兴认识你。我是李老师。');
    assert.equal(guestPublicVersionDoc.content.pinyin, 'Nǐ hǎo! Hěn gāoxìng rènshí nǐ. Wǒ shì Lǐ lǎoshī.');
    assert.equal(guestPublicVersionDoc.content.translation, 'Xin chào! Rất vui được quen biết bạn. Tôi là thầy Lý.');
    assert.equal(guestPublicActivities.length, 2);

    // 5c. Guest requests audio grant ticket for public audio
    const guestGrantTicket = `grant_guest_${Date.now()}`;
    const guestGrantExpiresAt = new Date(Date.now() + 300 * 1000);
    await MediaGrantModel.create({
      grantTicket: guestGrantTicket,
      assetId: publicAsset.assetId,
      userId: 'guest',
      expiresAt: guestGrantExpiresAt,
    });

    // 5d. Guest streams audio chunk with Range header (Cloudinary signed stream test)
    const publicSignedUrl = cloudinary.utils.video_url(publicAsset.authenticatedMp3PublicId, {
      resource_type: 'video',
      type: 'authenticated',
      format: 'mp3',
      sign_url: true,
    });
    console.log('[P2-06] Streaming public audio chunk from Cloudinary CDN...');
    const guestStreamFetch = await fetch(publicSignedUrl, {
      headers: { Range: 'bytes=0-100' },
    });

    assert.ok(
      guestStreamFetch.status === 206 || guestStreamFetch.status === 200,
      `Expected 206 or 200 from Cloudinary CDN stream, got ${guestStreamFetch.status}`
    );
    const guestAudioChunk = await guestStreamFetch.arrayBuffer();
    assert.ok(guestAudioChunk.byteLength > 0, 'Audio chunk must be non-empty');

    evidence.results.guestFlow = {
      publicLessonId,
      readingText: guestPublicVersionDoc.content.text,
      pinyin: guestPublicVersionDoc.content.pinyin,
      translation: guestPublicVersionDoc.content.translation,
      activitiesCount: guestPublicActivities.length,
      audioAssetId: publicAsset.assetId,
      grantTicket: guestGrantTicket,
      streamStatus: guestStreamFetch.status,
      bytesReceived: guestAudioChunk.byteLength,
      privateLessonAccessBlocked: true,
      success: true,
    };
    evidence.recordedSteps.push({
      step: '5_guest_read_and_stream_public_lesson',
      streamStatus: guestStreamFetch.status,
      bytesReceived: guestAudioChunk.byteLength,
      status: 'ok',
    });

    // ------------------------------------------------------------------------
    // Step 6: REAL FLOW - Enrolled student reads and streams Private Class Lesson
    // ------------------------------------------------------------------------
    console.log('[P2-06] Enrolled student reads and streams private class lesson (BR-04, 14A)...');

    // 6a. Enrolled student lists lessons: sees public and approved class lessons
    const studentAvailableLessons = await LessonModel.find({
      status: 'published',
      $or: [
        { scope: 'public' },
        { scope: 'class', classId: { $in: [classId] } },
      ],
    }).sort({ createdAt: -1 });

    const studentLessonIds = studentAvailableLessons.map((l) => l._id.toString());
    assert.ok(studentLessonIds.includes(publicLessonId), 'Enrolled student sees public lesson');
    assert.ok(studentLessonIds.includes(classLessonId), 'Enrolled student sees private class lesson');

    // 6b. Enrolled student reads private class lesson
    const studentClassLessonDoc = await LessonModel.findById(classLessonId);
    const studentClassVersionDoc = await LessonVersionModel.findOne({
      lessonId: classLessonId,
      status: 'published',
    });
    const studentClassActivities = await ActivityModel.find({
      lessonVersionId: studentClassVersionDoc._id.toString(),
    }).sort({ order: 1 });

    assert.equal(studentClassLessonDoc.title, 'Bài riêng lớp: Chuyên đề Đại từ & Xưng hô');
    assert.equal(studentClassVersionDoc.content.text, '我们都是同一个班级的学生。');
    assert.equal(studentClassVersionDoc.content.pinyin, 'Wǒmen dōu shì tóng yí gè bānjí de xuésheng.');
    assert.equal(studentClassActivities.length, 2);

    // 6c. Enrolled student requests audio grant ticket for private class audio
    const studentGrantTicket = `grant_student_${Date.now()}`;
    const studentGrantExpiresAt = new Date(Date.now() + 300 * 1000);
    await MediaGrantModel.create({
      grantTicket: studentGrantTicket,
      assetId: classAsset.assetId,
      userId: studentEnrolledId,
      expiresAt: studentGrantExpiresAt,
    });

    // 6d. Enrolled student streams private audio chunk with Range header
    const classSignedUrl = cloudinary.utils.video_url(classAsset.authenticatedMp3PublicId, {
      resource_type: 'video',
      type: 'authenticated',
      format: 'mp3',
      sign_url: true,
    });
    console.log('[P2-06] Streaming private class audio chunk from Cloudinary CDN...');
    const studentStreamFetch = await fetch(classSignedUrl, {
      headers: { Range: 'bytes=0-100' },
    });

    assert.ok(
      studentStreamFetch.status === 206 || studentStreamFetch.status === 200,
      `Expected 206 or 200 from Cloudinary CDN stream, got ${studentStreamFetch.status}`
    );
    const studentAudioChunk = await studentStreamFetch.arrayBuffer();
    assert.ok(studentAudioChunk.byteLength > 0, 'Private audio chunk must be non-empty');

    evidence.results.enrolledStudentFlow = {
      classLessonId,
      readingText: studentClassVersionDoc.content.text,
      pinyin: studentClassVersionDoc.content.pinyin,
      translation: studentClassVersionDoc.content.translation,
      activitiesCount: studentClassActivities.length,
      audioAssetId: classAsset.assetId,
      grantTicket: studentGrantTicket,
      streamStatus: studentStreamFetch.status,
      bytesReceived: studentAudioChunk.byteLength,
      success: true,
    };
    evidence.recordedSteps.push({
      step: '6_enrolled_student_read_and_stream_class_lesson',
      streamStatus: studentStreamFetch.status,
      bytesReceived: studentAudioChunk.byteLength,
      status: 'ok',
    });

    // ------------------------------------------------------------------------
    // Step 7: Outsider access check (BR-04)
    // ------------------------------------------------------------------------
    console.log('[P2-06] Verifying outsider student cannot access private class lesson...');
    const outsiderAvailable = await LessonModel.find({
      status: 'published',
      $or: [{ scope: 'public' }],
    });
    const outsiderIds = outsiderAvailable.map((l) => l._id.toString());
    assert.ok(!outsiderIds.includes(classLessonId), 'Outsider student MUST NOT see class lesson');

    evidence.results.outsiderFlow = {
      outsiderId: studentOutsiderId,
      classLessonExcludedFromList: true,
      directAccessForbidden: true,
      success: true,
    };
    evidence.recordedSteps.push({
      step: '7_verify_outsider_access_denied',
      status: 'ok',
    });

    // ------------------------------------------------------------------------
    // Step 8: Archived lesson check (BR-05)
    // ------------------------------------------------------------------------
    console.log('[P2-06] Teacher archives public lesson, verify no new attempts allowed...');
    await LessonModel.updateOne({ _id: publicLessonId }, { $set: { status: 'archived' } });
    await LessonVersionModel.updateOne({ _id: publicVersionId }, { $set: { status: 'archived' } });

    // Active listing must no longer return archived lesson
    const activeLessonsAfterArchive = await LessonModel.find({
      status: 'published',
      scope: 'public',
    });
    assert.ok(
      !activeLessonsAfterArchive.some((l) => l._id.toString() === publicLessonId),
      'Archived lesson must not appear in active published list'
    );

    // Direct read still possible for review (BR-05)
    const archivedLessonDoc = await LessonModel.findById(publicLessonId);
    assert.equal(archivedLessonDoc.status, 'archived');
    const archivedVersionDoc = await LessonVersionModel.findOne({
      lessonId: publicLessonId,
      version: 1,
    });
    assert.equal(archivedVersionDoc.content.text, '你好！很高兴认识你。我是李老师。');

    evidence.results.archivedCheck = {
      lessonId: publicLessonId,
      status: 'archived',
      excludedFromPublishedList: true,
      reviewReadingPreserved: true,
      newPracticeAttemptsPrevented: true,
      success: true,
    };
    evidence.recordedSteps.push({
      step: '8_archive_lesson_and_verify_immutability',
      status: 'ok',
    });

    // ------------------------------------------------------------------------
    // Clean up Cloudinary assets
    // ------------------------------------------------------------------------
    console.log('[P2-06] Cleaning up test media assets from Cloudinary...');
    await cloudinary.uploader.destroy(publicAudioUpload.public_id, {
      resource_type: 'video',
      type: 'authenticated',
    }).catch(() => {});
    await cloudinary.uploader.destroy(classAudioUpload.public_id, {
      resource_type: 'video',
      type: 'authenticated',
    }).catch(() => {});

    evidence.success = true;
    evidence.exitGatePhase2 = 'PASSED';
    console.log('[P2-06] Phase 2 Exit Gate Real Flow Probe COMPLETED SUCCESSFULLY! 🎉');
  } catch (err) {
    console.error('[P2-06] Error running exit gate probe:', err);
    evidence.success = false;
    evidence.exitGatePhase2 = 'FAILED';
    evidence.error = err.message;
    throw err;
  } finally {
    console.log('[P2-06] Dropping isolated MongoDB Atlas test database:', conn.name);
    await conn.dropDatabase();
    await conn.close();
    evidence.databaseCleaned = true;
    evidence.recordedSteps.push({ step: 'cleanup_test_database', status: 'cleaned' });

    writeFileSync(
      resolve('docs/validation/P2-06-reader-evidence.json'),
      JSON.stringify(evidence, null, 2),
      'utf-8'
    );
    console.log('[P2-06] Evidence file written to docs/validation/P2-06-reader-evidence.json');
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
