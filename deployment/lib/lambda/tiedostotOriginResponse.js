// Contains code generated or recommended by Amazon Q
exports.handler = async (event) => {
  const response = event.Records[0].cf.response;
  const headers = response.headers;

  function parseTimestampHeader(headerName) {
    const timestampHeader = headers[headerName];
    delete response.headers[headerName];
    if (timestampHeader && timestampHeader[0] && timestampHeader[0].value) {
      return new Date(timestampHeader[0].value).getTime();
    }
  }

  const publicationTime = parseTimestampHeader("x-amz-meta-publication-timestamp");
  const expirationTime = parseTimestampHeader("x-amz-meta-expiration-timestamp");
  const now = new Date().getTime();

  if (publicationTime && now < publicationTime) {
    return {
      status: "404",
      body: "",
      headers: {
        Expires: [{ key: "Expires", value: new Date(publicationTime).toUTCString() }],
      },
    };
  }

  if (expirationTime) {
    if (expirationTime < now) {
      return { status: "404", body: "" };
    }
    response.headers.Expires = [{ key: "Expires", value: new Date(expirationTime).toUTCString() }];
  }

  return response;
};
