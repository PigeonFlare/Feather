// Copyright Feather contributors. This process handles one sendNativeMessage.
#import <Foundation/Foundation.h>
#import <libproc.h>
#import <sys/sysctl.h>
#import <unistd.h>

static const uint64_t MiB = 1024 * 1024;

static NSString *pressure(void) {
    int level = 0;
    size_t size = sizeof(level);
    // Optional kernel statistic. Never infer pressure from "free" memory.
    if (sysctlbyname("kern.memorystatus_vm_pressure_level", &level, &size, NULL, 0)
        || size != sizeof(level)) return @"unknown";
    switch (level) {
        case DISPATCH_MEMORYPRESSURE_NORMAL:   return @"normal";
        case DISPATCH_MEMORYPRESSURE_WARN:     return @"warning";
        case DISPATCH_MEMORYPRESSURE_CRITICAL: return @"critical";
        default: return @"unknown";
    }
}

// Resident sizes can count shared pages multiple times. This is an estimate
// across stable Chrome profiles for this user, never a measure of savings.
static id chromeRss(void) {
    pid_t pids[8192];
    int bytes = proc_listpids(PROC_UID_ONLY, getuid(), pids, sizeof(pids));
    if (bytes <= 0 || bytes >= (int)sizeof(pids)) return NSNull.null;
    uint64_t total = 0;
    for (size_t i = 0; i < (size_t)bytes / sizeof(pid_t); i++) {
        char path[PROC_PIDPATHINFO_MAXSIZE];
        if (proc_pidpath(pids[i], path, sizeof(path)) <= 0) continue;
        if (!strstr(path, "/Google Chrome.app/Contents/")) continue;
        const char *name = strrchr(path, '/');
        if (!name || (strcmp(name, "/Google Chrome") &&
            strncmp(name, "/Google Chrome Helper", strlen("/Google Chrome Helper")))) continue;
        struct proc_taskinfo task;
        if (proc_pidinfo(pids[i], PROC_PIDTASKINFO, 0, &task, sizeof(task)) != sizeof(task))
            return NSNull.null;
        total += task.pti_resident_size;
    }
    return total ? @(total / MiB) : NSNull.null;
}

static BOOL validRequest(NSData *data) {
    id json = [NSJSONSerialization JSONObjectWithData:data options:0 error:NULL];
    if (![json isKindOfClass:NSDictionary.class] || [json count] != 2) return NO;
    id version = json[@"version"];
    return [json[@"type"] isEqual:@"snapshot"] && [version isEqual:@1] &&
           CFGetTypeID((__bridge CFTypeRef)version) != CFBooleanGetTypeID();
}

int main(int argc, char **argv) {
    @autoreleasepool {
        if (argc < 2 || strcmp(argv[1], FEATHER_ORIGIN)) return 2;
        uint32_t n;
        uint8_t frame[1024];
        if (fread(&n, sizeof(n), 1, stdin) != 1 || n == 0 || n > sizeof(frame)
            || fread(frame, 1, n, stdin) != n) return 3;
        NSDictionary *response;
        if (validRequest([NSData dataWithBytesNoCopy:frame length:n freeWhenDone:NO])) {
            NSProcessInfo *system = NSProcessInfo.processInfo;
            response = @{@"version": @1, @"ok": @YES, @"platform": @"macos",
                         @"memoryMiB": @(system.physicalMemory / MiB),
                         @"pressure": pressure(), @"lowPower": @(system.isLowPowerModeEnabled),
                         @"chromeRssMiB": chromeRss()};
        } else {
            response = @{@"version": @1, @"ok": @NO, @"error": @"invalid_request"};
        }
        NSData *output = [NSJSONSerialization dataWithJSONObject:response options:0 error:NULL];
        n = (uint32_t)output.length;
        return n && fwrite(&n, sizeof(n), 1, stdout) == 1 &&
               fwrite(output.bytes, 1, n, stdout) == n && !fflush(stdout) ? 0 : 4;
    }
}
