#pragma once

// Log lines go to /data/beatsaber/environmentporter.log (truncated at plugin load; read over FTP).
// Every line is tagged [EP]. Call log_open() once before logging. Safe from any thread.
void log_open(void);
void log_line(const char *fmt, ...) __attribute__((format(printf, 1, 2)));

#define LOG(fmt, ...) log_line("[EP] " fmt "\n", ##__VA_ARGS__)

#if EP_DEBUG
#define LOGD(fmt, ...) log_line("[EP][dbg] " fmt "\n", ##__VA_ARGS__)
#else
#define LOGD(fmt, ...) ((void)0)
#endif
