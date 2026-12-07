process.on("message", (message) => {
  if (message?.type !== "luna_frame") return;
  process.send?.(message);
});
