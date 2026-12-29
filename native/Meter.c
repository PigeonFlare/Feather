#include "Meter.h"
#include <libproc.h>
#include <sys/resource.h>
#include <string.h>
#include <unistd.h>
#include <mach/mach_time.h>

// Only account for standard Chrome processes of this user. No titles or URLs.
int featherProcesses(FeatherProcess *out, int capacity) {
    pid_t pids[8192];
    int bytes = proc_listpids(PROC_UID_ONLY, getuid(), pids, sizeof(pids));
    if(bytes<=0 || bytes>=(int)sizeof(pids))return -1;
    mach_timebase_info_data_t scale;
    mach_timebase_info(&scale);
    int n=0;
    for(int i=0;i<bytes/(int)sizeof(pid_t);i++){
        char path[PROC_PIDPATHINFO_MAXSIZE];
        if(proc_pidpath(pids[i],path,sizeof(path))<=0) continue;
        if(!strstr(path,"/Google Chrome.app/Contents/"))continue;
        char *name=strrchr(path,'/');
        if (!name || (strcmp(name,"/Google Chrome") &&
            strncmp(name,"/Google Chrome Helper",strlen("/Google Chrome Helper"))))continue;
        struct rusage_info_v2 r={0};
        if(proc_pid_rusage(pids[i],RUSAGE_INFO_V2,(rusage_info_t *)&r)!=0)continue;
        if(n>=capacity)return -1;
        uint64_t cpu=(uint64_t)((long double)(r.ri_user_time+r.ri_system_time)*scale.numer/scale.denom);
        out[n++]=(FeatherProcess){pids[i],r.ri_proc_start_abstime,cpu,r.ri_phys_footprint};
    }
    return n;
}
