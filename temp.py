k1 = 4
k2 = 5

a = 38

for i in range(126):
    ans = (i*31+16*k1+k2) % 53
    if (ans == a):
        if i > 47:
            print(chr(i))