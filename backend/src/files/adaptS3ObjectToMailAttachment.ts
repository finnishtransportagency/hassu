// Contains code generated or recommended by Amazon Q
import { GetObjectCommandOutput } from "@aws-sdk/client-s3";
import Mail from "nodemailer/lib/mailer";
import { Readable } from "stream";
import { log } from "../logger";
import { streamToBuffer } from "../util/streamUtil";

// Stream is buffered immediately to allow multiple reads (e.g. saveEmailAsFile + sendEmail both read attachments)
export default async function adaptS3ObjectOutputToMailAttachment(
  { ContentType, Body }: GetObjectCommandOutput,
  key: string
): Promise<Mail.Attachment | undefined> {
  if (!(Body instanceof Readable)) {
    log.error("Liitetiedoston sisällössä ongelmia");
    return undefined;
  }
  const contentType = !ContentType || ContentType == "null" ? "application/octet-stream" : ContentType;
  const getFilenamePartFromKey = (path: string) => path.substring(path.lastIndexOf("/") + 1);
  return {
    filename: getFilenamePartFromKey(key),
    contentDisposition: "attachment",
    contentType: contentType ?? "application/octet-stream",
    content: await streamToBuffer(Body),
  };
}
