// Disposable browser tree only. Report cumulative CPU milliseconds per live
// process and aggregate macOS physical footprint, never command lines.
#include <libproc.h>
#include <mach/mach_time.h>
#include <sys/resource.h>
#include <stdlib.h>
#include <stdio.h>
#include <string.h>
static int seen[2048],count;
static double scale;
static void sample(int pid){
  if(pid<=0||count>=2048)return;
  for(int i=0;i<count;i++)if(seen[i]==pid)return;
  struct rusage_info_v2 r={0};
  if(proc_pid_rusage(pid,RUSAGE_INFO_V2,(rusage_info_t *)&r)!=0)return;
  seen[count++]=pid;
  char name[PROC_PIDPATHINFO_MAXSIZE]={0};
  proc_pidpath(pid,name,sizeof(name));
  printf("%d %.3f %llu %d\n",pid,scale*(r.ri_user_time+r.ri_system_time),
    (unsigned long long)r.ri_phys_footprint,strstr(name,"Renderer")!=NULL);
  int children[256];
  int n=proc_listchildpids(pid,children,sizeof(children));
  for(int i=0;i<n&&i<256;i++)sample(children[i]);
}
int main(int argc,char **argv){
  if(argc!=2)return 1;
  mach_timebase_info_data_t tb;
  mach_timebase_info(&tb);
  scale=(double)tb.numer/tb.denom/1e6;
  sample(atoi(argv[1]));
  return count==0;
}
