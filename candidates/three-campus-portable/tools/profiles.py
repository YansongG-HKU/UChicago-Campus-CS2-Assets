"""Each model is a standalone extraction of its named record from Penn batch02."""
MODELS = {
    'HoustonHall': dict(stem='NA_HoustonHall_11x5', title='Houston Hall', folder='HoustonHall',
                        counts=[13908, 9288, 244], win=[204, 204, 204], repair=[9498, 4902, 0],
                        bounds=[44, 20, 21.5], site=[(0, 0, 9), (.36, -1, .42), 103.],
                        close=[(0, -7, 5.3), (.14, -1, .04), 21.], patch=False,
                        swatches={0: {(2620, 2968): (2616, 3016), (2055, 934): (2056, 968)}}),
    'IrvineAuditorium': dict(stem='NA_IrvineAuditorium_7x7', title='Irvine Auditorium',
                             folder='IrvineAuditorium-source-derived-corrective',
                             counts=[19196, 14504, 1040], win=[518, 518, 518], repair=[10744, 6916, 26],
                             bounds=[28, 28, 56.5], site=[(0, 0, 24), (.52, -1, .46), 156.],
                             close=[(0, -16, 10), (.1, -1, .04), 28.], patch=True,
                             swatches={
                                 0: {(930, 809): (3680, 1888), (1232, 1134): (3680, 2016),
                                     (1537, 1465): (3680, 2144), (1799, 1003): (3680, 2272),
                                     (3214, 3697): (3680, 2400), (3216, 3866): (3744, 2080)},
                                 2: {(1332, 1307): (608, 1184), (1408, 1390): (1184, 1888),
                                     (1473, 1274): (1184, 1696)}}),
    'SteinbergDietrich': dict(stem='NA_SteinbergDietrich_16x10', title='Steinberg–Dietrich Hall',
                              folder='SteinbergDietrich-source-pinned-Dec19',
                              counts=[24036, 14028, 1248], win=[330, 330, 330], repair=[17834, 7850, 0],
                              far_size=1024, bounds=[64, 40, 22], site=[(0, 0, 10), (.38, -1, .42), 159.],
                              close=[(0, -22, 8), (.1, -1, .04), 30.], patch=True,
                              swatches={
                                  0: {(1344, 1039): (3424, 2912), (2822, 3550): (3424, 3040),
                                      (3029, 1767): (3424, 3168), (3875, 3890): (736, 672),
                                      (3875, 3909): (608, 672), (3875, 3928): (480, 672),
                                      (3875, 3948): (864, 672)}})
}
