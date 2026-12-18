#pragma once

// Logs where the game faults (signal, registers, the code addresses on the stack as module+offset) to the plugin's
// log, then lets the system close the game as usual. Returns 0 if at least one fault signal is covered.
// Call it again later to refresh the module list and to put the handlers back if the game replaced them.
int crashlog_install(void);
