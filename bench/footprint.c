// Sample only the test browser PIDs supplied by the disposable browser harness.
#include <libproc.h>
#include <sys/resource.h>
#include <stdio.h>
#include <stdlib.h>
int main(int argc,char **argv) {
    unsigned long long total=0;
    int count=0;
    for(int i=1;i<argc;i++){
        struct rusage_info_v2 r={0};
        if(proc_pid_rusage(atoi(argv[i]),RUSAGE_INFO_V2,(rusage_info_t *)&r)==0) {
            total+=r.ri_phys_footprint; count++;
        }
    }
    printf("%llu %d\n",total,count);
    return 0;
}
