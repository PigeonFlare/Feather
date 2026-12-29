// Compare only against the test browser PID. No names or other PIDs are logged.
#import <AppKit/AppKit.h>
#include <mach/mach.h>
int main(int argc,char **argv) {
  if(argc!=2)return 1;
  @autoreleasepool {
    pid_t target=atoi(argv[1]);
    NSWorkspace *ws=[NSWorkspace sharedWorkspace];
    __block BOOL active=ws.frontmostApplication.processIdentifier==target;
    __block unsigned changes=0;
    void (^sample)(void)=^{
      BOOL now=ws.frontmostApplication.processIdentifier==target;
      if(now!=active){active=now;changes++;}
      host_cpu_load_info_data_t info;
      mach_msg_type_number_t n=HOST_CPU_LOAD_INFO_COUNT;
      if(host_statistics(mach_host_self(),HOST_CPU_LOAD_INFO,(host_info_t)&info,&n)!=KERN_SUCCESS)exit(2);
      unsigned long long busy=(unsigned long long)info.cpu_ticks[CPU_STATE_USER]+info.cpu_ticks[CPU_STATE_SYSTEM]+info.cpu_ticks[CPU_STATE_NICE];
      printf("%d %u %llu %llu\n",active,changes,busy,busy+info.cpu_ticks[CPU_STATE_IDLE]);
      fflush(stdout);
    };
    [ws.notificationCenter addObserverForName:NSWorkspaceDidActivateApplicationNotification
        object:nil queue:nil usingBlock:^(NSNotification *note){sample();}];
    sample();
    [NSTimer scheduledTimerWithTimeInterval:0.1 repeats:YES block:^(NSTimer *timer){sample();}];
    [[NSRunLoop currentRunLoop] run];
  }
}
