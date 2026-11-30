# 공격별 표시 원본

각 칸은 해당 구간에 화면에 나온 본체의 순서다. 잡기·연출 상태는 별도 열에 실었다. 전체 프레임 번호와 같은 그림의 유지 시간은 [전환표](transitions.csv)에 있다.

## danwoo · base

| 입력 | 준비 | 활성 | 회복 | 잡기·연출 |
|---|---|---|---|---|
| lp | lp_0 | lp_1 | lp_0 | — |
| hp | hp_p → hp_0 | hp_1 | hp_2 → hp_3 | — |
| lk | lk_0 | lk_1 | lk_0 | — |
| hk | hk_p → hk_0 | hk_1 | hk_2 → hk_3 | — |
| clp | crouch | clp | crouch | — |
| chp | chp_0 | danwoo_chp.drive → danwoo_chp.rise → danwoo_chp.peak | chp_0 | — |
| clk | crouch | clk | crouch | — |
| chk | crouch | chk | crouch | — |
| jp | jump | jp | jump | — |
| jk | jump | jk | jump | — |
| ovh | ovh_0 | ovh_1 | ovh_0 | — |
| throw | — | — | — | throw_0 → throw_1 |
| sp1 | palm_0 | palm_1 | palm_1 → sp_0 | — |
| sp2 | spin_0 → spin_t | spin_1 | spin_1 → idle_0 | — |
| super | slam_0 | slam_1 | slam_1 | — |

## cheolsan · base

| 입력 | 준비 | 활성 | 회복 | 잡기·연출 |
|---|---|---|---|---|
| lp | lp_0 | lp_1 | lp_0 | — |
| hp | hp_p → hp_0 | hp_1 | hp_2 → hp_3 | — |
| lk | lk_0 | lk_1 | lk_0 | — |
| hk | hk_p → hk_0 | hk_1 | hk_2 → hk_3 | — |
| clp | crouch | clp | crouch | — |
| chp | chp_0 | chp_1 | chp_0 | — |
| clk | crouch | clk | crouch | — |
| chk | crouch | chk | crouch | — |
| jp | jump | jp | jump | — |
| jk | jump | jk | jump | — |
| ovh | ovh_0 | ovh_1 | ovh_0 | — |
| throw | — | — | — | throw_0 → throw_1 |
| sp1 | throw_0 | — | — | throw_0 → lp_1 → hp_1 → lp_1 → hp_1 → lp_1 → throw_1 → sp_1 |
| sp2 | rush_0 | rush_1 → rush_2 → rush_3 | rush_0 | — |
| super | win | win | win | — |

## cheolsan · rage

| 입력 | 준비 | 활성 | 회복 | 잡기·연출 |
|---|---|---|---|---|
| lp | lp_0 | lp_1 | lp_0 | — |
| hp | hp_p → hp_0 | hp_1 | hp_2 → hp_3 | — |
| lk | lk_0 | lk_1 | lk_0 | — |
| hk | hk_p → hk_0 | hk_1 | hk_2 → hk_3 | — |
| clp | crouch | clp | crouch | — |
| chp | chp_0 | chp_1 | chp_0 | — |
| clk | crouch | clk | crouch | — |
| chk | crouch | chk | crouch | — |
| jp | jump | jp | jump | — |
| jk | jump | jk | jump | — |
| ovh | ovh_0 | ovh_1 | ovh_0 | — |
| throw | — | — | — | throw_0 → throw_1 |
| sp1 | throw_0 | — | — | throw_0 → lp_1 → hp_1 → lp_1 → hp_1 → lp_1 → throw_1 → sp_1 |
| sp2 | rush_0 | rush_1 → rush_2 → rush_3 | rush_0 | — |
| super | win | win | win | — |

## muyeong · base

| 입력 | 준비 | 활성 | 회복 | 잡기·연출 |
|---|---|---|---|---|
| lp | lp_0 | lp_1 | lp_1 → lp_0 | — |
| hp | hp_0 → hp_a | hp_1 | hp_2 → hp_3 | — |
| lk | lk_0 | lk_1 | lk_0 | — |
| hk | hk_p → hk_0 | hk_1 | hk_2 → hk_3 | — |
| clp | crouch | clp | crouch | — |
| chp | chp_0 | chp_1 | chp_0 | — |
| clk | crouch | clk | crouch | — |
| chk | crouch | chk | crouch | — |
| jp | jump | jp | jump | — |
| jk | jump | jk | jump | — |
| ovh | ovh_0 | ovh_1 | ovh_0 | — |
| throw | — | — | — | throw_0 → throw_1 |
| sp1 | rush_0 | — | — | hp_1 → chp_1 → lp_1 → hp_1 → chp_1 → lp_1 → hp_1 → rush_0 → rush_1 |
| sp2 | rush_0 | rush_1 → rush_2 | rush_3 → rush_0 | — |
| super | sp_0 | — | — | sp_0 → rush_3 |

## seolhwa · base

| 입력 | 준비 | 활성 | 회복 | 잡기·연출 |
|---|---|---|---|---|
| lp | lp_0 | lp_1 | lp_0 | — |
| hp | hp_p → hp_0 | hp_1 | hp_2 → hp_3 | — |
| lk | lk_0 | lk_1 | lk_0 | — |
| hk | hk_0 → hk_t | hk_1 | hk_r | — |
| clp | crouch | clp | crouch | — |
| chp | chp_0 | chp_1 | chp_0 | — |
| clk | crouch | clk | crouch | — |
| chk | crouch | chk | crouch | — |
| jp | jump | jp | jump | — |
| jk | jump | jk | jump | — |
| ovh | ovh_0 | ovh_1 | ovh_0 | — |
| throw | — | — | — | throw_0 → throw_1 |
| sp1 | rush_0 | rush_1 → rush_2 → rush_3 | rush_0 | — |
| sp2 | dp_0 | dp_1 → dp_2 | dp_3 → dp_4 → dp_5 | — |
| super | rush_0 | — | — | hk_1 → lk_1 → hk_1 → rush_1 → hk_t → rush_2 → lk_1 → hk_1 → dp_3 → ovh_1 |

## heukrim · base

| 입력 | 준비 | 활성 | 회복 | 잡기·연출 |
|---|---|---|---|---|
| lp | lp_0 | lp_1 | lp_0 | — |
| hp | hp_p → hp_0 | hp_1 | hp_2 → hp_3 | — |
| lk | lk_0 | lk_1 | lk_0 | — |
| hk | hk_p → hk_0 | hk_1 | hk_2 → hk_3 | — |
| clp | crouch | clp | crouch | — |
| chp | chp_0 | chp_1 | chp_0 | — |
| clk | crouch | clk | crouch | — |
| chk | crouch | chk | crouch | — |
| jp | jump | jp | jump | — |
| jk | jump | jk | jump | — |
| ovh | ovh_0 | ovh_1 | ovh_0 | — |
| throw | — | — | — | throw_0 → throw_1 |
| sp1 | draw_0 | draw_0 | draw_0 | — |
| sp2 | rush_0 → hidden | rush_1 | rush_0 | — |
| super | rush_0 → hidden | — | — | hp_1 → chp_1 → lp_1 → hp_1 → chp_1 → lp_1 → hp_1 → rush_0 → sp_1 |

## heukrim · armed

| 입력 | 준비 | 활성 | 회복 | 잡기·연출 |
|---|---|---|---|---|
| lp | heukrimsw.lp_0 | heukrimsw.lp_1 | heukrimsw.lp_0 | — |
| hp | heukrimsw.hp_p → heukrimsw.hp_0 | heukrimsw.hp_1 | heukrimsw.hp_2 → heukrimsw.hp_3 | — |
| lk | heukrimsw.lk_0 | heukrimsw.lk_1 | heukrimsw.lk_0 | — |
| hk | heukrimsw.hk_p → heukrimsw.hk_0 | heukrimsw.hk_1 | heukrimsw.hk_2 → heukrimsw.hk_3 | — |
| clp | heukrimsw.crouch | heukrimsw.clp | heukrimsw.crouch | — |
| chp | heukrimsw.chp_0 | heukrimsw.chp_1 | heukrimsw.chp_0 | — |
| clk | heukrimsw.crouch | heukrimsw.clk | heukrimsw.crouch | — |
| chk | heukrimsw.crouch | heukrimsw.chk | heukrimsw.crouch | — |
| jp | heukrimsw.jump | heukrimsw.jp | heukrimsw.jump | — |
| jk | heukrimsw.jump | heukrimsw.jk | heukrimsw.jump | — |
| ovh | heukrimsw.ovh_0 | heukrimsw.ovh_1 | heukrimsw.ovh_0 | — |
| throw | — | — | — | heukrimsw.throw_0 → heukrimsw.throw_1 |
| sp1 | heukrimsw.draw_0 | heukrimsw.draw_0 | heukrimsw.draw_0 | — |
| sp2 | heukrimsw.rush_0 → hidden | heukrimsw.rush_1 | heukrimsw.rush_0 | — |
| super | heukrimsw.rush_0 → hidden | — | — | heukrimsw.hp_1 → heukrimsw.chp_1 → heukrimsw.lp_1 → heukrimsw.hp_1 → heukrimsw.chp_1 → heukrimsw.lp_1 → heukrimsw.hp_1 → heukrimsw.rush_0 → heukrimsw.sp_1 |

## hongryeon · base

| 입력 | 준비 | 활성 | 회복 | 잡기·연출 |
|---|---|---|---|---|
| lp | lp_0 | lp_1 | lp_0 | — |
| hp | hp_0 → hp_a | hp_1 → hp_k | hp_k → hp_r | — |
| lk | lk_0 | lk_1 | lk_0 | — |
| hk | hk_0 → hk_t | hk_1 | hk_r → idle_1 | — |
| clp | crouch | clp | crouch | — |
| chp | chp_0 | chp_1 | chp_0 | — |
| clk | crouch | clk | crouch | — |
| chk | crouch | chk | crouch | — |
| jp | jump | jp | jump | — |
| jk | jump | jk | jump | — |
| ovh | ovh_0 | ovh_1 | ovh_0 | — |
| throw | — | — | — | throw_0 → throw_1 |
| sp1 | sp_0 | sp_1 | sp_2 → rush_0 | — |
| sp2 | dp_0 | dp_1 → dp_2 → dp_3 | dp_4 → dp_1 → dp_2 → dp_3 → dp_5 | — |
| super | su_0 → su_1 → su_0 → su_1 | sp_1 | sp_0 | — |

## cheonma · base

| 입력 | 준비 | 활성 | 회복 | 잡기·연출 |
|---|---|---|---|---|
| lp | lp_0 | lp_1 | lp_0 | — |
| hp | hp_p → hp_0 | hp_1 | hp_2 → hp_3 | — |
| lk | lk_0 | lk_1 | lk_0 | — |
| hk | hk_p → hk_0 | hk_1 | hk_2 → hk_3 | — |
| clp | crouch | clp | crouch | — |
| chp | chp_0 | chp_1 | chp_0 | — |
| clk | crouch | clk | crouch | — |
| chk | crouch | chk | crouch | — |
| jp | jump | jp | jump | — |
| jk | jump | jk | jump | — |
| ovh | ovh_0 | ovh_1 | ovh_0 | — |
| throw | — | — | — | throw_0 → throw_1 |
| sp1 | palm_0 | palm_1 | palm_1 → hp_3 | — |
| sp2 | draw_0 | draw_0 | draw_0 | — |
| super | draw_0 | cheonmasw.sp_a → cheonmasw.ovh_1 → cheonmasw.sp_1 → sp_1 | cheonmasw.sp_1 | — |

## cheonma · armed

| 입력 | 준비 | 활성 | 회복 | 잡기·연출 |
|---|---|---|---|---|
| lp | cheonmasw.lp_0 | cheonmasw.lp_1 | cheonmasw.lp_1 → cheonmasw.lp_0 | — |
| hp | cheonmasw.hp_0 → cheonmasw.hp_a | cheonmasw.hp_1 | cheonmasw.hp_2 → cheonmasw.hp_3 | — |
| lk | cheonmasw.lk_0 | cheonmasw.lk_1 | cheonmasw.lk_0 | — |
| hk | cheonmasw.hk_p → cheonmasw.hk_0 | cheonmasw.hk_1 | cheonmasw.hk_2 → cheonmasw.hk_3 | — |
| clp | cheonmasw.crouch | cheonmasw.clp | cheonmasw.crouch | — |
| chp | cheonmasw.chp_0 | cheonmasw.chp_1 | cheonmasw.chp_0 | — |
| clk | cheonmasw.crouch | cheonmasw.clk | cheonmasw.crouch | — |
| chk | cheonmasw.crouch | cheonmasw.chk | cheonmasw.crouch | — |
| jp | cheonmasw.jump | cheonmasw.jp | cheonmasw.jump | — |
| jk | cheonmasw.jump | cheonmasw.jk | cheonmasw.jump | — |
| ovh | cheonmasw.ovh_0 | cheonmasw.ovh_1 | cheonmasw.ovh_0 | — |
| throw | — | — | — | cheonmasw.throw_0 → cheonmasw.throw_1 |
| sp1 | cheonmasw.palm_0 | cheonmasw.palm_1 | cheonmasw.palm_0 | — |
| sp2 | cheonmasw.draw_0 | cheonmasw.draw_0 | cheonmasw.draw_0 | — |
| super | cheonmasw.sp_a | cheonmasw.sp_a → cheonmasw.ovh_1 → cheonmasw.sp_1 | cheonmasw.sp_1 | — |

## cheonma · awakened

| 입력 | 준비 | 활성 | 회복 | 잡기·연출 |
|---|---|---|---|---|
| lp | lp_0 | lp_1 | lp_0 | — |
