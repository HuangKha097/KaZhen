import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import { v2 as cloudinary } from 'cloudinary';
import { UserSchema } from '../dist/users/schemas/user.schema.js';
import { LearningClassSchema } from '../dist/classes/schemas/class.schema.js';
import { ClassMembershipSchema } from '../dist/classes/schemas/membership.schema.js';
import { LessonSchema } from '../dist/lessons/schemas/lesson.schema.js';
import { LessonVersionSchema } from '../dist/lessons/schemas/lesson-version.schema.js';
import { ActivitySchema } from '../dist/lessons/schemas/activity.schema.js';
import { MediaAssetSchema } from '../dist/media/schemas/media-asset.schema.js';
import { MediaGrantSchema } from '../dist/media/schemas/media-grant.schema.js';
import { UsersRepository } from '../dist/users/users.repository.js';
import { ClassesRepository } from '../dist/classes/classes.repository.js';
import { MembershipsRepository } from '../dist/classes/memberships.repository.js';
import { ClassesService } from '../dist/classes/classes.service.js';
import { MediaService } from '../dist/media/media.service.js';
import { assertFixtureDatabase } from '../dist/database/database-config.js';

function wav() {
  const sampleRate = 8000, samples = sampleRate;
  const buffer = Buffer.alloc(44 + samples * 2);
  buffer.write('RIFF'); buffer.writeUInt32LE(36 + samples * 2, 4); buffer.write('WAVE', 8);
  buffer.write('fmt ', 12); buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22); buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28); buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34); buffer.write('data', 36); buffer.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) buffer.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 440 * i / sampleRate) * 20000), 44 + i * 2);
  return buffer;
}

async function statusOf(promise) {
  try { await promise; return 200; } catch (error) { return error.status ?? 0; }
}

async function drain(stream) { for await (const _ of stream) {} }

test('P2-04 live signed upload, metadata, private playback and cleanup', { timeout: 120000 }, async () => {
  if (process.env.NODE_ENV === 'production') throw new Error('Production fixture forbidden');
  process.loadEnvFile(new URL('../.env', import.meta.url));
  const dbName = `kazhen_test_p204_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
  assertFixtureDatabase(dbName, { NODE_ENV: 'test', ENABLE_DB_FIXTURES: 'true' });
  cloudinary.config({ cloud_name: process.env.CLOUDINARY_CLOUD_NAME, api_key: process.env.CLOUDINARY_API_KEY, api_secret: process.env.CLOUDINARY_API_SECRET });
  const conn = await mongoose.createConnection(process.env.MONGODB_URI, { dbName, autoCreate: false, autoIndex: false, serverSelectionTimeoutMS: 15000 }).asPromise();
  let publicId;
  let m4aPublicId;
  let videoPublicId;
  let passed = false;
  const checks = {};
  try {
    assert.deepEqual(await conn.db.listCollections().toArray(), []);
    const Users = conn.model('User', UserSchema);
    const Classes = conn.model('LearningClass', LearningClassSchema);
    const Memberships = conn.model('ClassMembership', ClassMembershipSchema);
    const Lessons = conn.model('Lesson', LessonSchema);
    const Versions = conn.model('LessonVersion', LessonVersionSchema);
    const Activities = conn.model('Activity', ActivitySchema);
    const Assets = conn.model('MediaAsset', MediaAssetSchema);
    const Grants = conn.model('MediaGrant', MediaGrantSchema);
    for (const model of [Users, Classes, Memberships, Lessons, Versions, Activities, Assets, Grants]) { await model.createCollection(); await model.createIndexes(); }
    const indexes = await Assets.listIndexes();
    assert.ok(indexes.some(i => i.key?.assetId === 1 && i.unique));
    assert.ok(indexes.some(i => i.key?.publicId === 1 && i.unique));
    checks.indexes = true;
    for (const id of ['teacher', 'student', 'pending', 'other']) await Users.create({ clerkUserId: id, role: id === 'teacher' ? 'teacher' : 'student', displayName: id, locale: 'vi', status: 'active' });
    const cls = await Classes.create({ teacherId: 'teacher', name: 'Media test', code: 'MEDIA1', status: 'active' });
    const classId = cls._id.toString();
    const otherClass = await Classes.create({ teacherId: 'teacher', name: 'Other class', code: 'MEDIA2', status: 'active' });
    await Memberships.create([{ classId, userId: 'student', status: 'approved' }, { classId, userId: 'pending', status: 'pending' }]);
    await Memberships.create({ classId: otherClass._id.toString(), userId: 'other', status: 'approved' });
    const classesRepo = new ClassesRepository(Classes);
    const classes = new ClassesService(classesRepo, new MembershipsRepository(Memberships), new UsersRepository(Users));
    const media = new MediaService(Assets, Grants, Lessons, Versions, Activities, classes, classesRepo, new UsersRepository(Users));
    assert.equal(await statusOf(media.uploadSignature('other', 'class', classId, 'audio/wav', 16044)), 403);
    assert.equal(await statusOf(media.uploadSignature('teacher', 'class', classId, 'video/mp4', 16044)), 400);
    assert.equal(await statusOf(media.uploadSignature('teacher', 'class', classId, 'audio/wav', 20_000_001)), 400);
    const signed = await media.uploadSignature('teacher', 'class', classId, 'audio/wav', 16044);
    publicId = signed.fields.public_id;
    assert.equal(signed.maxBytes, 20_000_000);
    assert.equal(signed.maxSeconds, 300);
    const form = new FormData();
    for (const [key, value] of Object.entries(signed.fields)) form.set(key, String(value));
    form.set('file', new Blob([wav()], { type: 'audio/wav' }), 'test.wav');
    const upload = await fetch(signed.uploadUrl, { method: 'POST', body: form });
    const uploadBody = await upload.json();
    assert.equal(upload.status, 200, JSON.stringify(uploadBody.error ?? {}));
    assert.equal(uploadBody.public_id, publicId);
    assert.equal(uploadBody.type, 'authenticated');
    const replay = await fetch(signed.uploadUrl, { method: 'POST', body: form });
    const replayBody = await replay.json();
    assert.equal(replayBody.asset_id, uploadBody.asset_id, 'Signed upload cannot replace the original asset');
    assert.equal(replayBody.version, uploadBody.version, 'Signed upload cannot create a new version');
    checks.signedUpload = true;
    assert.equal(await statusOf(media.confirm('other', signed.assetId)), 403);
    const remote = await cloudinary.api.resource(publicId, { resource_type: 'video', type: 'authenticated', media_metadata: true });
    assert.equal(remote.is_audio, true);
    assert.equal(remote.has_audio, true);
    assert.equal(remote.has_video, false);
    assert.ok(remote.audio_codec);
    const confirmed = await media.confirm('teacher', signed.assetId);
    assert.equal(confirmed.status, 'ready');
    assert.equal(confirmed.format, 'wav');
    assert.ok(confirmed.duration > 0 && confirmed.duration <= 300);
    assert.ok(confirmed.bytes > 0 && confirmed.bytes <= 20_000_000);
    checks.confirm = true;
    const rawOriginal = cloudinary.url(publicId, { resource_type: 'video', type: 'authenticated', format: 'wav', secure: true });
    const rawMp3 = cloudinary.url(publicId, { resource_type: 'video', type: 'authenticated', format: 'mp3', transformation: [{ fetch_format: 'mp3' }], secure: true });
    const [originalResponse, mp3Response] = await Promise.all([fetch(rawOriginal, { method: 'HEAD' }), fetch(rawMp3, { method: 'HEAD' })]);
    assert.equal(originalResponse.status, 401);
    assert.equal(mp3Response.status, 401);
    checks.originalAndMp3Protected = true;
    assert.equal(await statusOf(media.grantAccess(signed.assetId, 'student')), 403); // Unlinked audio is private.
    const lesson = await Lessons.create({ teacherId: 'teacher', title: 'Audio', slug: 'media-test', scope: 'class', classId, status: 'published', currentVersion: 1, publishedVersion: 1 });
    await Versions.create({ lessonId: lesson._id.toString(), version: 1, status: 'published', title: 'Audio', visibility: 'class', allowedClassIds: [classId], content: { audioAssetId: signed.assetId }, publishedAt: new Date() });
    await media.assertReadyForLesson(signed.assetId, 'teacher', 'class', classId);
    assert.equal(await statusOf(media.assertReadyForLesson(signed.assetId, 'other', 'class', classId)), 400);
    assert.equal(await statusOf(media.grantAccess(signed.assetId, 'pending')), 403);
    assert.equal(await statusOf(media.grantAccess(signed.assetId, 'other')), 403);
    const granted = await media.grantAccess(signed.assetId, 'student');
    assert.ok(granted.expiresAt.getTime() - Date.now() <= 300_000);
    assert.equal(await statusOf(media.streamAudio('wrong-asset', granted.grantTicket, 'bytes=0-1')), 401);
    const part = await media.streamAudio(signed.assetId, granted.grantTicket, 'bytes=0-1');
    assert.equal(part.status, 206);
    assert.match(part.headers['content-range'], /^bytes 0-1\//);
    assert.equal(part.headers['content-length'], '2');
    assert.equal(part.headers['Content-Type'], 'audio/mpeg');
    await drain(part.stream);
    const seek = await media.streamAudio(signed.assetId, granted.grantTicket, 'bytes=500-1500');
    assert.equal(seek.status, 206);
    assert.match(seek.headers['content-range'], /^bytes 500-1500\//);
    await drain(seek.stream);
    assert.equal((await media.cleanupUnlinked(new Date(Date.now() + 1000))).deleted, 0, 'Referenced published audio must survive cleanup');
    checks.membershipRange = true;
    await Memberships.updateOne({ classId, userId: 'student' }, { $set: { status: 'revoked' } });
    assert.equal(await statusOf(media.streamAudio(signed.assetId, granted.grantTicket, 'bytes=2-3')), 403);
    checks.revocation = true;
    await Memberships.updateOne({ classId, userId: 'student' }, { $set: { status: 'left' } });
    assert.equal(await statusOf(media.streamAudio(signed.assetId, granted.grantTicket, 'bytes=2-3')), 403);
    await Memberships.updateOne({ classId, userId: 'student' }, { $set: { status: 'approved' } });
    const renewed = await media.renewGrant(signed.assetId, granted.grantTicket, 'student');
    assert.notEqual(renewed.grantTicket, granted.grantTicket);
    await Grants.updateOne({ grantTicket: renewed.grantTicket }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    assert.equal(await statusOf(media.streamAudio(signed.assetId, renewed.grantTicket, 'bytes=2-3')), 401);
    const afterExpiry = await media.renewGrant(signed.assetId, renewed.grantTicket, 'student');
    assert.notEqual(afterExpiry.grantTicket, renewed.grantTicket);
    const resumed = await media.streamAudio(signed.assetId, afterExpiry.grantTicket, 'bytes=2-3');
    assert.equal(resumed.status, 206);
    await drain(resumed.stream);
    checks.expiry = true;
    const teacherGrant = await media.grantAccess(signed.assetId, 'teacher');
    await Users.updateOne({ clerkUserId: 'teacher' }, { $set: { role: 'student' } });
    assert.equal(await statusOf(media.streamAudio(signed.assetId, teacherGrant.grantTicket, 'bytes=0-1')), 403);
    await Users.updateOne({ clerkUserId: 'teacher' }, { $set: { role: 'teacher' } });
    await Lessons.deleteOne({ _id: lesson._id });
    await Versions.deleteMany({ lessonId: lesson._id.toString() });
    const cleaned = await media.cleanupUnlinked(new Date(Date.now() + 1000));
    assert.equal(cleaned.deleted, 1);
    publicId = undefined;
    checks.cleanup = true;

    const m4aBytes = await readFile(new URL('./media-fixture.m4a', import.meta.url));
    const publicSigned = await media.uploadSignature('teacher', 'public', undefined, 'audio/mp4', m4aBytes.length);
    m4aPublicId = publicSigned.fields.public_id;
    const publicForm = new FormData();
    for (const [key, value] of Object.entries(publicSigned.fields)) publicForm.set(key, String(value));
    publicForm.set('file', new Blob([new Uint8Array(m4aBytes)], { type: 'audio/mp4' }), 'test.m4a');
    const publicUpload = await fetch(publicSigned.uploadUrl, { method: 'POST', body: publicForm });
    assert.equal(publicUpload.status, 200, JSON.stringify((await publicUpload.json()).error ?? {}));
    const publicConfirmed = await media.confirm('teacher', publicSigned.assetId);
    assert.equal(publicConfirmed.format, 'm4a');
    const publicLesson = await Lessons.create({ teacherId: 'teacher', title: 'Public audio', slug: 'public-media-test', scope: 'public', status: 'published', currentVersion: 1, publishedVersion: 1 });
    await Versions.create({ lessonId: publicLesson._id.toString(), version: 1, status: 'published', title: 'Public audio', visibility: 'public', content: { audioAssetId: publicSigned.assetId }, publishedAt: new Date() });
    const publicGrant = await media.grantAccess(publicSigned.assetId);
    const publicPart = await media.streamAudio(publicSigned.assetId, publicGrant.grantTicket, 'bytes=0-1');
    assert.equal(publicPart.status, 206);
    await drain(publicPart.stream);
    await Lessons.deleteOne({ _id: publicLesson._id });
    await Versions.deleteMany({ lessonId: publicLesson._id.toString() });
    assert.equal((await media.cleanupUnlinked(new Date(Date.now() + 1000))).deleted, 1);
    m4aPublicId = undefined;
    checks.publicM4a = true;

    const videoBytes = await readFile(new URL('./media-fixture-video.mp4', import.meta.url));
    const videoSigned = await media.uploadSignature('teacher', 'public', undefined, 'audio/mp4', videoBytes.length);
    videoPublicId = videoSigned.fields.public_id;
    const videoForm = new FormData();
    for (const [key, value] of Object.entries(videoSigned.fields)) videoForm.set(key, String(value));
    videoForm.set('file', new Blob([new Uint8Array(videoBytes)], { type: 'audio/mp4' }), 'disguised.mp4');
    const videoUpload = await fetch(videoSigned.uploadUrl, { method: 'POST', body: videoForm });
    assert.equal(videoUpload.status, 200, JSON.stringify((await videoUpload.json()).error ?? {}));
    assert.equal(await statusOf(media.confirm('teacher', videoSigned.assetId)), 400);
    assert.equal((await Assets.findOne({ assetId: videoSigned.assetId })).status, 'failed');
    assert.equal((await media.cleanupUnlinked(new Date(Date.now() + 1000))).deleted, 1);
    videoPublicId = undefined;
    checks.videoRejected = true;

    const originalResource = cloudinary.api.resource;
    const originalDestroy = cloudinary.uploader.destroy;
    const originalFetch = globalThis.fetch;
    let destroyedInvalid = 0;
    try {
      cloudinary.uploader.destroy = async () => { destroyedInvalid++; return { result: 'ok' }; };
      for (const [bytes, duration] of [[20_000_001, 1], [20_000_000, 300.001]]) {
        const issued = await media.uploadSignature('teacher', 'public', undefined, 'audio/wav', 100);
        cloudinary.api.resource = async () => ({ public_id: issued.fields.public_id, resource_type: 'video', type: 'authenticated', format: 'wav', bytes, duration, is_audio: true, has_audio: true, has_video: false, audio_codec: 'pcm_s16le' });
        assert.equal(await statusOf(media.confirm('teacher', issued.assetId)), 400);
        assert.equal((await Assets.findOne({ assetId: issued.assetId })).status, 'failed');
      }
      assert.equal(destroyedInvalid, 2);
      const boundary = await media.uploadSignature('teacher', 'public', undefined, 'audio/wav', 20_000_000);
      cloudinary.api.resource = async () => ({ public_id: boundary.fields.public_id, resource_type: 'video', type: 'authenticated', format: 'wav', bytes: 20_000_000, duration: 300, is_audio: true, has_audio: true, has_video: false, audio_codec: 'pcm_s16le' });
      globalThis.fetch = async () => new Response(null, { status: 200, headers: { 'content-type': 'audio/mpeg' } });
      assert.equal((await media.confirm('teacher', boundary.assetId)).status, 'ready');
      checks.exactLimits = true;
    } finally {
      cloudinary.api.resource = originalResource;
      cloudinary.uploader.destroy = originalDestroy;
      globalThis.fetch = originalFetch;
    }
    passed = true;
  } finally {
    if (publicId) await cloudinary.uploader.destroy(publicId, { resource_type: 'video', type: 'authenticated', invalidate: true }).catch(() => {});
    if (m4aPublicId) await cloudinary.uploader.destroy(m4aPublicId, { resource_type: 'video', type: 'authenticated', invalidate: true }).catch(() => {});
    if (videoPublicId) await cloudinary.uploader.destroy(videoPublicId, { resource_type: 'video', type: 'authenticated', invalidate: true }).catch(() => {});
    if (conn?.db && /^kazhen_test_p204_/.test(conn.name)) await conn.dropDatabase();
    await conn.close();
    await writeFile(new URL('../../../docs/validation/P2-04-live-evidence.json', import.meta.url), JSON.stringify({ ticket: 'P2-04', passed, checks, environment: 'isolated Atlas database and Cloudinary development account', timestamp: new Date().toISOString() }, null, 2));
  }
});

