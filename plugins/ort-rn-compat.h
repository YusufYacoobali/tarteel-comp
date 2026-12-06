#ifdef __OBJC__
#import <React/RCTBridge.h>
@interface RCTCxxBridge : RCTBridge
@property (nonatomic, readonly) void *runtime;
@end
#endif
