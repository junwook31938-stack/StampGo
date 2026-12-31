extends SceneTree
## Godot 4 호환 1차 에셋(20종 중 실전 16종) 크롭·투명화 SceneTree 스크립트
## UTF-8 (no BOM)
## 지원 5모드: flood_white, global_white_holes, soft_white_matte, black_luma_alpha, black_decal
## 실행 예시:
##   godot --headless --script tools/godot/crop_sheets.gd -- --raw="E:\StampGo_Project\에셋" --out="E:\StampGo_Project\public\assets"

const TILE_MAPPING := [
	["Forest.png", "tile_forest.png"],
	["Mountain.png", "tile_mountain.png"],
	["Swamp.png", "tile_swamp.png"],
	["야간(Night) 지형 바닥 타일 수정본.png", "tile_night.png"],
	["Fortress Wall.png", "tile_fortress.png"],
]

const SHEETS := [
	{
		"src": "적군 SD 몸통 파츠.png",
		"subdir": "sprites/enemies",
		"cols": 4, "rows": 4, "size": 256,
		"mode": "flood_white",
		"names": [
			"enemy_goblin_infantry", "enemy_goblin_shaman", "enemy_bandit_raider", "enemy_wild_wolf",
			"enemy_orc_warrior", "enemy_orc_berserker", "enemy_swamp_leech", "enemy_undead_skeleton",
			"enemy_shadow_assassin", "enemy_mountain_crossbow", "enemy_gargoyle", "enemy_griffin",
			"enemy_wyvern", "enemy_orc_warchief", "enemy_dark_knight_captain", "enemy_rock_golem",
		],
	},
	{
		"src": "대형 바위 골렘 보스 수정본.png",
		"subdir": "sprites/enemies",
		"cols": 1, "rows": 1, "size": 256,
		"mode": "flood_white",
		"names": ["enemy_rock_golem"],
	},
	{
		"src": "지형 프롭 시트.png",
		"subdir": "sprites/props",
		"cols": 4, "rows": 4, "size": 256,
		"mode": "flood_white",
		"names": [
			"prop_oak_tree", "prop_forest_bush", "prop_tree_stump", "prop_cliff_rock",
			"prop_rubble_pile", "prop_broken_statue", "decal_mud_puddle", "prop_dead_tree",
			"prop_swamp_reeds", "prop_campfire", "prop_pillar_torch", "prop_camp_tent",
			"prop_wall_pillar", "prop_barricade", "prop_battle_banner", "prop_watchtower_ruin",
		],
	},
	{
		"src": "전투 VFX 시트.png",
		"subdir": "vfx",
		"cols": 4, "rows": 4, "size": 256,
		"mode": "black_luma_alpha",
		"cell_modes": {
			"decal_crater": "black_decal",
			"decal_scorch": "black_decal",
			"decal_rubble_bones": "black_decal",
			"decal_slash_scar": "black_decal",
		},
		"names": [
			"vfx_slash_small", "vfx_slash_large", "vfx_cone_shockwave", "vfx_arrow_proj",
			"vfx_sword_wave", "vfx_explosion", "vfx_lightning", "vfx_vine_snare",
			"vfx_magic_shield", "vfx_heal_cross", "vfx_hit_starburst", "vfx_ground_ring",
			"decal_crater", "decal_scorch", "decal_rubble_bones", "decal_slash_scar",
		],
	},
	{
		"src": "UI 아이콘 시트.png",
		"subdir": "ui/icons",
		"cols": 4, "rows": 4, "size": 128,
		"mode": "flood_white",
		"names": [
			"race_human", "race_elf", "race_dwarf", "race_orc",
			"race_beastkin", "race_tiefling", "class_warrior", "class_rogue",
			"class_archer", "class_mage", "class_barbarian", "terrain_forest",
			"terrain_mountain", "terrain_swamp", "terrain_night", "terrain_fortress",
		],
	},
	{
		"src": "전용 결재용 스탬프 시트.png",
		"subdir": "ui/stamps",
		"cols": 4, "rows": 2, "size": 256,
		"mode": "flood_white",
		"cell_modes": {
			"stamp_reject": "global_white_holes",
			"stamp_expired": "global_white_holes",
			"stamp_claimed": "global_white_holes",
		},
		"names": [
			"stamp_dispatch", "stamp_hire", "stamp_approve", "stamp_mediate",
			"stamp_inherit", "stamp_reject", "stamp_expired", "stamp_claimed",
		],
	},
	{
		"src": "소모품·보급품·선물·암시장 아이콘 시트.png",
		"subdir": "ui/items",
		"cols": 4, "rows": 4, "size": 128,
		"mode": "flood_white",
		"names": [
			"item_heal_salve", "item_fire_oil", "item_smoke_bomb", "item_frost_potion",
			"item_express_carriage", "item_camp_rations", "item_scout_compass", "item_antidote_vial",
			"gift_dwarf_ale", "gift_elf_poetry", "gift_whetstone", "gift_ruby_brooch",
			"item_reconcile_tea", "item_indulgence_scroll", "item_treasure_map", "item_blackmarket_chest",
		],
	},
	{
		"src": "표정 파츠 시트.png",
		"subdir": "avatar/faces",
		"cols": 4, "rows": 4, "size": 128,
		"mode": "soft_white_matte",
		"names": [
			"face_wink_smug", "face_coin_greedy", "face_drunk_dizzy", "face_deadpan",
			"face_berserk_rage", "face_fierce_grit", "face_star_hype", "face_sly_cat",
			"face_panic_terror", "face_hit_wince", "face_soul_shock", "face_ko_xx",
			"face_overworked", "face_peaceful_sleep", "face_teary_puppy", "face_heart_eyes",
		],
	},
	{
		"src": "만화적 소품 상태 마크 이펙트 시트.png",
		"subdir": "avatar/comics",
		"cols": 4, "rows": 4, "size": 128,
		"mode": "flood_white",
		"names": [
			"prop_mouth_rose", "prop_eye_monocle", "prop_forehead_talisman", "prop_eye_heart_glasses",
			"prop_eye_eyepatch", "prop_eye_spiral_glasses", "prop_head_halo", "prop_cheek_bandage",
			"fx_hearts", "fx_sweat_drops", "fx_anger_vein", "fx_escaping_ghost",
			"fx_floating_coins", "fx_bubbles", "fx_stun_stars", "fx_gloom_cloud",
		],
	},
	{
		"src": "무표정 베이스 종족 파츠 시트.png",
		"subdir": "avatar/base_race",
		"cols": 4, "rows": 4, "size": 256,
		"mode": "flood_white",
		"names": [
			"body_standard", "body_stocky", "body_slim", "outfit_basic_tunic",
			"race_horn_demon", "race_ear_elf", "race_ear_wolf", "race_ear_fox",
			"hair_dwarf_beard", "hair_spiky_tint", "hair_topknot_bone", "hair_punk_mohawk",
			"back_demon_tail", "back_wolf_tail", "back_fox_tail", "back_angel_wings",
		],
	},
	{
		"src": "직업 복장 B급 모자 투구 시트.png",
		"subdir": "avatar/outfit_hat",
		"cols": 4, "rows": 4, "size": 256,
		"mode": "flood_white",
		"names": [
			"outfit_paladin", "outfit_knight", "outfit_assassin", "outfit_barbarian",
			"outfit_wizard", "outfit_wizard_patched", "outfit_ranger", "outfit_tavern_apron",
			"hat_knight_helm", "hat_dwarf_helm", "hat_assassin_hood", "hat_wizard_patched",
			"hat_cooking_pot", "hat_ranger_feather", "hat_paper_crown", "hat_nightcap",
		],
	},
]

func _init() -> void:
	var raw_dir := "E:/StampGo_Project/에셋"
	var out_dir := "E:/StampGo_Project/public/assets"
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--raw="):
			raw_dir = arg.substr(6)
		elif arg.begins_with("--out="):
			out_dir = arg.substr(6)

	print("Godot 4 crop_sheets.gd start: raw=", raw_dir, " out=", out_dir)
	var saved_count := 0

	# 1) 지형 바닥 타일 5종 (512x512 불투명 + 우하단 워터마크 패치)
	var tile_out := out_dir.path_join("tiles")
	DirAccess.make_dir_recursive_absolute(tile_out)
	for pair in TILE_MAPPING:
		var src_path := raw_dir.path_join(pair[0])
		var dst_path := tile_out.path_join(pair[1])
		var img := Image.load_from_file(src_path)
		if img == null:
			push_error("Failed to load tile: " + src_path)
			continue
		img.convert(Image.FORMAT_RGBA8)
		_clean_tile_corner(img)
		img.resize(512, 512, Image.INTERPOLATE_LANCZOS)
		img.save_png(dst_path)
		saved_count += 1

	# 2) 시트 11종 크롭 및 5모드 투명화
	for spec in SHEETS:
		var src_path := raw_dir.path_join(spec["src"])
		var sheet := Image.load_from_file(src_path)
		if sheet == null:
			push_error("Failed to load sheet: " + src_path)
			continue
		sheet.convert(Image.FORMAT_RGBA8)
		var out_sub := out_dir.path_join(spec["subdir"])
		DirAccess.make_dir_recursive_absolute(out_sub)

		var cols: int = spec["cols"]
		var rows: int = spec["rows"]
		var target_size: int = spec["size"]
		var cell_w := float(sheet.get_width()) / float(cols)
		var cell_h := float(sheet.get_height()) / float(rows)
		var names: Array = spec["names"]
		var cell_modes: Dictionary = spec.get("cell_modes", {})

		for idx in range(names.size()):
			var name_str: String = names[idx]
			var r := idx / cols
			var c := idx % cols
			var mx := cell_w * 0.015
			var my := cell_h * 0.015
			var rx := int(round(c * cell_w + mx))
			var ry := int(round(r * cell_h + my))
			var rw := maxi(1, int(round(cell_w - mx * 2.0)))
			var rh := maxi(1, int(round(cell_h - my * 2.0)))
			var cell := sheet.get_region(Rect2i(rx, ry, rw, rh))
			var mode: String = cell_modes.get(name_str, spec["mode"])
			_apply_mode(cell, mode)
			var fitted := _trim_and_fit(cell, target_size, 0.07)
			fitted.save_png(out_sub.path_join(name_str + ".png"))
			saved_count += 1

	print("Godot 4 crop_sheets.gd done. processed=", saved_count)
	quit(0)

func _dist_white(c: Color) -> float:
	var dr := 1.0 - c.r
	var dg := 1.0 - c.g
	var db := 1.0 - c.b
	return sqrt(dr * dr + dg * dg + db * db) * 255.0

func _clean_tile_corner(img: Image) -> void:
	var w := img.get_width()
	var h := img.get_height()
	var pw := maxi(24, int(round(w * 0.125)))
	var ph := maxi(24, int(round(h * 0.125)))
	var x0 := w - pw
	var y0 := h - ph
	var feather := maxi(8, mini(28, mini(pw / 4, ph / 4)))
	for y in range(ph):
		for x in range(pw):
			var up := img.get_pixel(x0 + x, y0 - ph + y)
			var left := img.get_pixel(x0 - pw + x, y0 + y)
			var patch := Color(
				up.r * 0.55 + left.r * 0.45,
				up.g * 0.55 + left.g * 0.45,
				up.b * 0.55 + left.b * 0.45,
				1.0
			)
			var fx := clampf(float(x + 1) / float(feather), 0.0, 1.0)
			var fy := clampf(float(y + 1) / float(feather), 0.0, 1.0)
			var t := minf(fx, fy)
			var dst := img.get_pixel(x0 + x, y0 + y)
			img.set_pixel(x0 + x, y0 + y, dst.lerp(patch, t))

func _apply_mode(img: Image, mode: String) -> void:
	match mode:
		"flood_white":
			_apply_flood_white(img, 28.0)
		"global_white_holes":
			_apply_global_white_holes(img, 34.0, 68.0)
		"soft_white_matte":
			_apply_soft_white_matte(img)
		"black_luma_alpha":
			_apply_black_luma_alpha(img)
		"black_decal":
			_apply_black_decal(img, 14.0, 28.0)

func _apply_flood_white(img: Image, thresh: float) -> void:
	var w := img.get_width()
	var h := img.get_height()
	var visited := PackedByteArray()
	visited.resize(w * h)
	var queue: Array[Vector2i] = []
	for p in [Vector2i(0, 0), Vector2i(w - 1, 0), Vector2i(0, h - 1), Vector2i(w - 1, h - 1)]:
		if _dist_white(img.get_pixel(p.x, p.y)) <= thresh:
			queue.append(p)
			visited[p.y * w + p.x] = 1
	var head := 0
	while head < queue.size():
		var cur := queue[head]
		head += 1
		img.set_pixel(cur.x, cur.y, Color(0, 0, 0, 0))
		for d in [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1)]:
			var nx := cur.x + d.x
			var ny := cur.y + d.y
			if nx >= 0 and nx < w and ny >= 0 and ny < h:
				var idx := ny * w + nx
				if visited[idx] == 0 and _dist_white(img.get_pixel(nx, ny)) <= thresh:
					visited[idx] = 1
					queue.append(Vector2i(nx, ny))

func _apply_global_white_holes(img: Image, hard_t: float, soft_t: float) -> void:
	var w := img.get_width()
	var h := img.get_height()
	for y in range(h):
		for x in range(w):
			var c := img.get_pixel(x, y)
			var d := _dist_white(c)
			if d <= hard_t:
				img.set_pixel(x, y, Color(0, 0, 0, 0))
			elif d < soft_t:
				var t := (d - hard_t) / (soft_t - hard_t)
				var safe_a := maxf(t, 0.15)
				img.set_pixel(x, y, Color(
					clampf((c.r - (1.0 - t)) / safe_a, 0.0, 1.0),
					clampf((c.g - (1.0 - t)) / safe_a, 0.0, 1.0),
					clampf((c.b - (1.0 - t)) / safe_a, 0.0, 1.0),
					t
				))

func _apply_soft_white_matte(img: Image) -> void:
	var w := img.get_width()
	var h := img.get_height()
	var ext_bg := PackedByteArray()
	ext_bg.resize(w * h)
	var queue: Array[Vector2i] = []
	for p in [Vector2i(0, 0), Vector2i(w - 1, 0), Vector2i(0, h - 1), Vector2i(w - 1, h - 1)]:
		if _dist_white(img.get_pixel(p.x, p.y)) <= 45.0:
			queue.append(p)
			ext_bg[p.y * w + p.x] = 1
	var head := 0
	while head < queue.size():
		var cur := queue[head]
		head += 1
		for d in [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1)]:
			var nx := cur.x + d.x
			var ny := cur.y + d.y
			if nx >= 0 and nx < w and ny >= 0 and ny < h:
				var idx := ny * w + nx
				if ext_bg[idx] == 0 and _dist_white(img.get_pixel(nx, ny)) <= 45.0:
					ext_bg[idx] = 1
					queue.append(Vector2i(nx, ny))

	for y in range(h):
		for x in range(w):
			var c := img.get_pixel(x, y)
			var idx := y * w + x
			var min_ch := minf(c.r, minf(c.g, c.b))
			var max_ch := maxf(c.r, maxf(c.g, c.b))
			var sat := max_ch - min_ch
			if ext_bg[idx] == 0 and min_ch >= 0.86 and sat <= 0.095:
				img.set_pixel(x, y, Color(c.r, c.g, c.b, 1.0))
				continue
			var luma := 0.299 * c.r + 0.587 * c.g + 0.114 * c.b
			var a := clampf((1.0 - min_ch) / 0.84, 0.0, 1.0)
			a = maxf(a, clampf(sat / 0.37, 0.0, 1.0) * 0.92)
			if luma < 0.47:
				a = 1.0
			if ext_bg[idx] == 1 and _dist_white(c) <= 22.0:
				a = 0.0
			var safe_a := maxf(a, 0.08)
			img.set_pixel(x, y, Color(
				clampf((c.r - (1.0 - a)) / safe_a, 0.0, 1.0),
				clampf((c.g - (1.0 - a)) / safe_a, 0.0, 1.0),
				clampf((c.b - (1.0 - a)) / safe_a, 0.0, 1.0),
				a
			))

func _apply_black_luma_alpha(img: Image) -> void:
	var w := img.get_width()
	var h := img.get_height()
	for y in range(h):
		for x in range(w):
			var c := img.get_pixel(x, y)
			var a := maxf(c.r, maxf(c.g, c.b))
			if a < 0.03:
				img.set_pixel(x, y, Color(0, 0, 0, 0))
			else:
				img.set_pixel(x, y, Color(
					clampf(c.r / a, 0.0, 1.0),
					clampf(c.g / a, 0.0, 1.0),
					clampf(c.b / a, 0.0, 1.0),
					a
				))

func _apply_black_decal(img: Image, low_t: float, high_t: float) -> void:
	var w := img.get_width()
	var h := img.get_height()
	for y in range(h):
		for x in range(w):
			var c := img.get_pixel(x, y)
			var luma := (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) * 255.0
			var a := clampf((luma - low_t) / maxf(1.0, high_t - low_t), 0.0, 1.0)
			img.set_pixel(x, y, Color(c.r, c.g, c.b, a))

func _trim_and_fit(img: Image, target_size: int, pad_ratio: float) -> Image:
	var used := img.get_used_rect()
	if used.size.x <= 0 or used.size.y <= 0:
		return Image.create(target_size, target_size, false, Image.FORMAT_RGBA8)
	var cropped := img.get_region(used)
	var inner := maxi(1, int(round(target_size * (1.0 - pad_ratio * 2.0))))
	var scale := minf(float(inner) / float(cropped.get_width()), float(inner) / float(cropped.get_height()))
	var nw := maxi(1, int(round(cropped.get_width() * scale)))
	var nh := maxi(1, int(round(cropped.get_height() * scale)))
	cropped.resize(nw, nh, Image.INTERPOLATE_LANCZOS)
	var canvas := Image.create(target_size, target_size, false, Image.FORMAT_RGBA8)
	canvas.blit_rect(cropped, Rect2i(0, 0, nw, nh), Vector2i((target_size - nw) / 2, (target_size - nh) / 2))
	return canvas
