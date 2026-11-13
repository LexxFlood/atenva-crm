export function createPollingPolicy(now=Date.now) {
  let activityAt=now(),changedAt=now(),failures=0,next=2500;
  return {
    activity(){activityAt=now();failures=0;next=2500;},
    success(changed){failures=0;if(changed)changedAt=now();next=now()-Math.max(activityAt,changedAt)>60_000?15_000:2_500;},
    failure(retryAfterMs=0){failures++;next=Math.min(300_000,Math.max(Math.min(120_000,5000*2**Math.min(failures,5)),Number(retryAfterMs)||0));},
    delay(){return next;}
  };
}

