import { v2 as cloudinary } from 'cloudinary';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { env } from '../../config/env.js';
import { httpError } from '../../utils/httpError.js';

const EXPENSE_BILL_FOLDER = 'shekhawat-fintrack/expense-bills';

function getConfigurationPresence(client) {
  const sdkConfig = client.config() || {};
  return {
    environment: {
      cloudNamePresent: Boolean(env.cloudinaryCloudName),
      apiKeyPresent: Boolean(env.cloudinaryApiKey),
      apiSecretPresent: Boolean(env.cloudinaryApiSecret)
    },
    sdk: {
      cloudNamePresent: Boolean(sdkConfig.cloud_name),
      apiKeyPresent: Boolean(sdkConfig.api_key),
      apiSecretPresent: Boolean(sdkConfig.api_secret)
    }
  };
}

function safeErrorMessage(error) {
  let message = typeof error?.message === 'string'
    ? error.message
    : typeof error?.error?.message === 'string'
      ? error.error.message
      : 'Unknown Cloudinary upload error.';
  for (const credential of [env.cloudinaryApiKey, env.cloudinaryApiSecret]) {
    if (credential) {
      message = message.split(credential).join('[REDACTED]');
      message = message.split(encodeURIComponent(credential)).join('[REDACTED]');
    }
  }
  return message
    .replace(/\bBearer\s+[^\s,;]+/gi, 'Bearer [REDACTED]')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[REDACTED]')
    .replace(/(authorization\s*[:=]\s*)[^\s,;]+/gi, '$1[REDACTED]')
    .replace(/((?:api[_-]?key|api[_-]?secret)\s*[:=]\s*)[^\s,;&]+/gi, '$1[REDACTED]');
}

function logCloudinaryUploadFailure(error, client) {
  const httpStatusCode = error?.http_code ?? error?.httpCode ?? error?.statusCode ?? error?.status
    ?? error?.error?.http_code ?? null;
  const errorCode = error?.code ?? error?.error?.code ?? null;

  console.error('Cloudinary bill image upload failed.', {
    errorName: typeof error?.name === 'string'
      ? error.name
      : typeof error?.error?.name === 'string' ? error.error.name : 'Error',
    httpStatusCode: typeof httpStatusCode === 'number' || typeof httpStatusCode === 'string'
      ? httpStatusCode
      : null,
    errorCode: typeof errorCode === 'number' || typeof errorCode === 'string' ? errorCode : null,
    errorMessage: safeErrorMessage(error),
    configuration: getConfigurationPresence(client)
  });
}

function configureCloudinary() {
  if (!env.cloudinaryCloudName || !env.cloudinaryApiKey || !env.cloudinaryApiSecret) {
    console.error('Cloudinary configuration is incomplete.', {
      errorName: 'CloudinaryConfigurationError',
      httpStatusCode: null,
      errorCode: null,
      errorMessage: 'One or more required Cloudinary environment variables are missing.',
      configuration: {
        environment: {
          cloudNamePresent: Boolean(env.cloudinaryCloudName),
          apiKeyPresent: Boolean(env.cloudinaryApiKey),
          apiSecretPresent: Boolean(env.cloudinaryApiSecret)
        },
        sdk: { cloudNamePresent: false, apiKeyPresent: false, apiSecretPresent: false }
      }
    });
    throw httpError(503, 'Bill image storage is not configured.');
  }

  cloudinary.config({
    cloud_name: env.cloudinaryCloudName,
    api_key: env.cloudinaryApiKey,
    api_secret: env.cloudinaryApiSecret,
    secure: true
  });
  return cloudinary;
}

export async function uploadBillImage(file) {
  const client = configureCloudinary();
  return new Promise((resolve, reject) => {
    let settled = false;
    const fail = (error) => {
      if (settled) return;
      settled = true;
      logCloudinaryUploadFailure(error, client);
      reject(httpError(502, 'Bill image upload failed.'));
    };

    try {
      const upload = client.uploader.upload_stream({
        folder: EXPENSE_BILL_FOLDER,
        public_id: randomUUID(),
        resource_type: 'image',
        overwrite: false
      }, (error, result) => {
        if (error) return fail(error);
        if (!result?.public_id || !result.secure_url) {
          return fail(new Error('Cloudinary upload completed without the expected asset fields.'));
        }
        settled = true;
        return resolve({
          publicId: result.public_id,
          secureUrl: result.secure_url,
          metadata: {
            format: result.format,
            width: result.width,
            height: result.height,
            bytes: result.bytes
          }
        });
      });
      const source = Readable.from([file.buffer]);
      source.once('error', fail);
      upload.once('error', fail);
      source.pipe(upload);
    } catch (error) {
      fail(error);
    }
  });
}

export async function deleteBillImage(publicId) {
  const client = configureCloudinary();
  try {
    const result = await client.uploader.destroy(publicId, {
      resource_type: 'image',
      invalidate: true
    });
    return result.result === 'ok' || result.result === 'not found';
  } catch {
    throw httpError(502, 'Bill image cleanup failed.');
  }
}

export const cloudinaryFolder = EXPENSE_BILL_FOLDER;
