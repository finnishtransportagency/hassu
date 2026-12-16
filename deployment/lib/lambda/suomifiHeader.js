// Contains code generated or recommended by Amazon Q
exports.handler = async (event) => {
  const request = event.Records[0].cf.request;
  const headers = request.headers;
  if (headers.cookie) {
    for (const cookie of headers.cookie) {
      const cookies = Object.fromEntries(cookie.value.split("; ").map((v) => v.split(/=(.*)/s).map(decodeURIComponent)));
      if (cookies["x-vls-access-token"]) {
        request.origin.custom.customHeaders["x-vls-access-token"] = [{ key: "x-vls-access-token", value: cookies["x-vls-access-token"] }];
        break;
      }
    }
  }
  return request;
};
