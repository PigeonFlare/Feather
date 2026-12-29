#include <stdint.h>
typedef struct { int32_t pid; uint64_t started, cpu, footprint; } FeatherProcess;
int featherProcesses(FeatherProcess *out, int capacity);
