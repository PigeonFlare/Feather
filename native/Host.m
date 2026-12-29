// Copyright Feather contributors. One-shot snapshots or an explicitly linked policy stream.
#import <Foundation/Foundation.h>
#import <libproc.h>
#import <sys/sysctl.h>
#import <unistd.h>
#import <fcntl.h>
#import <sys/stat.h>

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

static BOOL sendFrame(NSDictionary *response) {
    NSData *output = [NSJSONSerialization dataWithJSONObject:response options:0 error:NULL];
    uint32_t n = (uint32_t)output.length;
    return n && fwrite(&n, sizeof(n), 1, stdout) == 1 &&
           fwrite(output.bytes, 1, n, stdout) == n && !fflush(stdout);
}

// Read a fixed, bounded enum beside the installed executable. No browser-supplied paths.
static NSString *mode(NSString *directory) {
    char value[16] = {0};
    int fd = open([[directory stringByAppendingPathComponent:@"mode"] fileSystemRepresentation],
                  O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
    if (fd >= 0) {
        struct stat st;
        if (fstat(fd, &st) == 0 && S_ISREG(st.st_mode)) {
            ssize_t n = read(fd, value, sizeof(value)-1);
            close(fd);
            if (n == 6 && !memcmp(value, "paused", 6)) return @"paused";
            if (n == 5 && !memcmp(value, "boost", 5)) return @"boost";
            if (n == 8 && !memcmp(value, "balanced", 8)) return @"balanced";
        } else close(fd);
    }
    NSProcessInfo *sys = NSProcessInfo.processInfo;
    NSString *level = pressure();
    return sys.lowPowerModeEnabled || sys.thermalState >= NSProcessInfoThermalStateSerious ||
        [level isEqual:@"warning"] || [level isEqual:@"critical"] ? @"boost" : @"balanced";
}

static int streamPolicy(void) {
    char selfPath[PROC_PIDPATHINFO_MAXSIZE];
    if (proc_pidpath(getpid(),selfPath,sizeof(selfPath))<=0) return 5;
    NSString *directory = [[NSString stringWithUTF8String:selfPath] stringByDeletingLastPathComponent];
    int fd = open(directory.fileSystemRepresentation, O_EVTONLY);
    if (fd < 0) return 5;
    dispatch_queue_t q = dispatch_get_main_queue();
    __attribute__((objc_precise_lifetime)) dispatch_source_t changes = dispatch_source_create(DISPATCH_SOURCE_TYPE_VNODE, fd,
        DISPATCH_VNODE_WRITE|DISPATCH_VNODE_RENAME|DISPATCH_VNODE_DELETE, q);
    __attribute__((objc_precise_lifetime)) dispatch_source_t memory = dispatch_source_create(DISPATCH_SOURCE_TYPE_MEMORYPRESSURE,0,
        DISPATCH_MEMORYPRESSURE_NORMAL|DISPATCH_MEMORYPRESSURE_WARN|DISPATCH_MEMORYPRESSURE_CRITICAL,q);
    __attribute__((objc_precise_lifetime)) dispatch_source_t eof = dispatch_source_create(DISPATCH_SOURCE_TYPE_READ, STDIN_FILENO,0,q);
    __block NSString *last;
    void (^publish)(void) = ^{
        @autoreleasepool {
            NSString *value = mode(directory);
            if (![last isEqual:value]) {
                last = value;
                if (!sendFrame(@{@"version":@1,@"policy":value})) exit(4);
            }
        }
    };
    dispatch_source_set_event_handler(eof, ^{ exit(0); });
    dispatch_source_set_event_handler(changes, ^{
        if (dispatch_source_get_data(changes) & (DISPATCH_VNODE_RENAME|DISPATCH_VNODE_DELETE)) exit(0);
        publish();
    });
    dispatch_source_set_event_handler(memory,publish);
    for (NSString *name in @[NSProcessInfoPowerStateDidChangeNotification, NSProcessInfoThermalStateDidChangeNotification]) {
        [NSNotificationCenter.defaultCenter addObserverForName:name object:nil queue:nil
            usingBlock:^(NSNotification *note) { (void)note; dispatch_async(q,publish); }];
    }
    dispatch_resume(changes);
    dispatch_resume(memory);
    dispatch_resume(eof);
    publish();
    dispatch_main();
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
        NSData *request = [NSData dataWithBytesNoCopy:frame length:n freeWhenDone:NO];
        id object = [NSJSONSerialization JSONObjectWithData:request options:0 error:NULL];
        if ([object isEqual:@{@"type":@"watch",@"version":@1}] &&
            CFGetTypeID((__bridge CFTypeRef)object[@"version"]) != CFBooleanGetTypeID())
            return streamPolicy();
        if (validRequest(request)) {
            NSProcessInfo *system = NSProcessInfo.processInfo;
            response = @{@"version": @1, @"ok": @YES, @"platform": @"macos",
                         @"memoryMiB": @(system.physicalMemory / MiB),
                         @"pressure": pressure(), @"lowPower": @(system.isLowPowerModeEnabled),
                         @"chromeRssMiB": chromeRss()};
        } else {
            response = @{@"version": @1, @"ok": @NO, @"error": @"invalid_request"};
        }
        return sendFrame(response) ? 0 : 4;
    }
}
