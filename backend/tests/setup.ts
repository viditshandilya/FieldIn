process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ??= 'postgres://fieldin:fieldin_dev@localhost:5432/fieldin_test';
process.env.TEST_DATABASE_URL ??= 'postgres://fieldin:fieldin_dev@localhost:5432/fieldin_test';
process.env.JWT_ACCESS_SECRET ??= 'test-secret-test-secret-test-secret-1234';
process.env.BCRYPT_ROUNDS = '4';
process.env.UPLOAD_DIR = (await import('node:os')).tmpdir() + '/fieldin-test-uploads';
